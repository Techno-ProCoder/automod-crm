import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTabFromUrl } from '../../hooks/useTabFromUrl';
import { useMyJobUrlState } from '../../hooks/useMyJobUrlState';
import axios from 'axios';
import {
  FiBriefcase,
  FiCheckCircle,
  FiClock,
  FiAlertCircle,
  FiCalendar,
  FiUser,
  FiEye,
  FiMapPin,
  FiActivity,
  FiTarget,
  FiBarChart,
  FiPlay,
  FiSquare,
  FiRefreshCw,
  FiArrowRight,
  FiPlus,
  FiFilter,
  FiChevronDown,
  FiX,
  FiSearch
} from 'react-icons/fi';
import { showSuccess, showError } from "../../components/shared/NotificationContainer";
import ConfirmationModal from "../../components/shared/ConfirmationModal";
import LiveTimer from "../../components/shared/LiveTimer";
import CreationTimer from "../../components/shared/CreationTimer";
import {
  applyOptimisticJobStartDetails,
  formatCreationTimerMinutes,
  getCreationToStartMinutes,
} from "../../utils/jobCreationTimer";
import JobMediaUpload from "../../components/shared/JobMediaUpload";
import DirectJobForm from "../../components/forms/DirectJobForm";
import JobLinkedOffersSection from "../../components/jobs/JobLinkedOffersSection";
import JobOptionalFieldsSection from "../../components/jobs/JobOptionalFieldsSection";
import { hasVisibleJobOptionalFields } from "../../utils/jobOptionalFields";
import JobRequestedDeliverySection from "../../components/jobs/JobRequestedDeliverySection";
import { hasRequestedDelivery } from "../../utils/jobDeliveryFields";
import CrmSkeleton from "../../components/shared/CrmSkeleton";
import {
  staffTableScrollWrap,
  staffTableSurface,
  staffTableLayout,
  staffStickyTh,
  staffTdFixed,
} from "../../components/shared/staffTableUi";
import { formatJobDateTimeParts, getJobTimestamp } from "../../utils/formatJobDateTime";
import {
  formatDelayReporterLabel,
  getDelayEntryMessage,
  sortDelaysNewestFirst,
} from "../../utils/jobDelayDisplay";
import { mapStepsInJobForService } from "../../utils/patchJobServiceSteps";
import {
  isWorkTimelineStepCompleted,
  isWorkTimelineStepRunning,
} from "../../utils/workTimelineStepStatus";
import {
  timestampInDateRange,
  CRM_FILTER_TOOLBAR_ROW,
  CRM_FILTER_TOOLBAR_CLASS,
  CRM_FILTER_TOOLBAR_SINGLE_LINE,
  CRM_FILTER_TOOLBAR_SEARCH_WRAP,
  CRM_FILTER_DATE_ROW,
  crmFilterDateInputStyle,
} from "../../utils/tableDateRangeFilter";
import { computeServiceStepBufferFromJob } from "../../utils/jobServiceStepBuffer";
import {
  getMandatoryStepImageMessage,
  jobRequiresStageImages,
  isStepAssignedToCurrentViewer,
  canViewerStartJobFromList,
  canViewerWaiveReimage,
  isReceivedStepName,
  formatJobStatusLabel,
  isRecheckStepName,
  isServiceWorkAllowed,
  getServiceWorkBlockedMessage,
  getPostJobWorkBlockedMessage,
  isJobWaitingStatus,
  JOB_WAITING_STATUS_MESSAGE,
  getJobWaitingBlockedMessage,
  resolveStepTiming,
  applyOptimisticStageStepTiming,
} from "../../utils/jobStageSteps";
import {
  TIER1_PAGE_INNER,
  TIER1_STATS_GRID,
  TIER1_PAGE_HEADER,
  TIER1_PAGE_ACTIONS,
  TIER1_TABLE_SCROLL,
  TIER1_SEARCH_FIELD,
  TIER1_TWO_COL_GRID,
  CRM_DETAIL_SPLIT,
  CRM_DETAIL_SPLIT_LEFT,
  CRM_MYJOBS_CURRENT_PANEL,
  CRM_MYJOBS_TIMELINE_PANEL,
  CRM_MYJOBS_TIMELINE_SCROLL,
  CRM_MYJOBS_TIMELINE_HEADER,
  CRM_MYJOBS_TIMELINE_HEADER_BADGES,
  CRM_JOB_STEP_CARD,
  CRM_JOB_STEP_HEADER,
  CRM_JOB_STEP_TITLE,
  CRM_JOB_STEP_ACTIONS,
  CRM_JOB_SERVICE_HEADER,
  CRM_JOB_SERVICE_HEADER_ACTIONS,
  CRM_JOB_BULK_CONTROLS,
  CRM_JOB_PHASE_BLOCK,
} from "../../utils/tier1Responsive";
import { useSilentPoll } from "../../hooks/useSilentPoll";
import { REFRESH_INTERVALS } from "../../constants/refreshIntervals";

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

const theme = {
  primary: "#FF7A00",
  secondary: "#2E2E2E",
  accent: "#C3F8F2",
  background: "#FFFFFF",
  border: "#E5E5E5",
  textPrimary: "#1A1A1A",
  textSecondary: "#4B4B4B",
  error: "#FF5757",
  buttonHover: "#E56B00",
  scrollbarThumb: "#FF7A00",
  scrollbarTrack: "#F2F2F2",
};

const cardColors = {
  assigned: "#0284C7",
  completed: "#16A34A",
  inProgress: "#FF7A00",
  pending: "#4F46E5",
  completionRate: "#3B82F6",
  total: "#CA8A04",
  delayed: "#334155"
};

function isReimageStepName(name) {
  const n = String(name || '').toUpperCase();
  return n.startsWith('RE-IMAGE') || n.startsWith('REIMAGE');
}

/** Map a timeline row to jobs.stages[] index. Service rows use short names; DB stages use "Service — Step". */
function resolveStageIndexInJob(stages, { isStage, stageIndex, stepName, serviceName }) {
  if (!Array.isArray(stages) || stages.length === 0) return -1;
  if (isStage && stageIndex !== null && stageIndex !== undefined && stageIndex >= 0) {
    return stageIndex;
  }
  const sn = String(stepName || '').trim();
  if (!sn) return -1;
  const candidates = [sn];
  const svc = String(serviceName || '').trim();
  if (svc) {
    candidates.push(`${svc} — ${sn}`, `${svc} - ${sn}`, `${svc} – ${sn}`);
  }
  for (const c of candidates) {
    const i = stages.findIndex((s) => s && String(s.name || '').trim() === c);
    if (i >= 0) return i;
  }
  return -1;
}

function getLatestDelayReasonForStage(delays, stageIndex) {
  if (!Array.isArray(delays) || stageIndex == null || stageIndex < 0) return null;
  const matches = delays.filter((d) => d && Number(d.stage_index) === Number(stageIndex));
  if (matches.length === 0) return null;
  matches.sort((a, b) => new Date(b.at || 0) - new Date(a.at || 0));
  const r = matches[0].reason;
  return r && String(r).trim() ? String(r).trim() : null;
}

const Tier4Jobs = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const { syncJobSelectionToUrl } = useMyJobUrlState({ embedded: false });
  const [assignedJobs, setAssignedJobs] = useState([]);
  const [jobStats, setJobStats] = useState(null);
  const [userLocation, setUserLocation] = useState(null);
  const [userLocationId, setUserLocationId] = useState(null);
  const [showDirectJobForm, setShowDirectJobForm] = useState(false);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('all');
  const [activeTab, setActiveTab] = useState('assigned-jobs');
  useTabFromUrl(setActiveTab, ["assigned-jobs", "current-job"]);
  const [selectedJobId, setSelectedJobId] = useState(null);
  const [currentJob, setCurrentJob] = useState(null);
  const [jobDetailsLoading, setJobDetailsLoading] = useState(false);
  const [jobSummary, setJobSummary] = useState(null);
  const [stepTimerRunning, setStepTimerRunning] = useState(null);
  const [search, setSearch] = useState("");
  const [filterJobDateFrom, setFilterJobDateFrom] = useState("");
  const [filterJobDateTo, setFilterJobDateTo] = useState("");
  const [liveElapsedMinutes, setLiveElapsedMinutes] = useState(0);
  const [liveBufferMinutes, setLiveBufferMinutes] = useState(0);
  const [startingJobId, setStartingJobId] = useState(null);
  const [waivingReimageStageIdx, setWaivingReimageStageIdx] = useState(null);
  const [delayFormStageIndex, setDelayFormStageIndex] = useState(null);
  const [delayReasonDraft, setDelayReasonDraft] = useState('');
  const [delaySubmitting, setDelaySubmitting] = useState(false);
  /** Per-service bulk timer: `start:${key}` | `end:${key}` while a bulk op runs for that service row. */
  const [bulkServiceBusyKey, setBulkServiceBusyKey] = useState(null);

  const [confirmationModal, setConfirmationModal] = useState({
    isOpen: false,
    title: "",
    message: "",
    onConfirm: null,
    type: "neutral", // or 'danger', 'warning'
    confirmText: "Confirm",
    hideCancel: false,
  });

  const requestConfirmation = (options) => {
    setConfirmationModal({
      ...options,
      isOpen: true,
      onConfirm: options.onConfirm,
      type: options.type || "neutral",
      confirmText: options.confirmText || "Confirm",
      hideCancel: !!options.hideCancel,
    });
  };

  const showJobWaitingModal = () => {
    setConfirmationModal({
      isOpen: true,
      title: "Job is in Waiting status",
      message: JOB_WAITING_STATUS_MESSAGE,
      onConfirm: null,
      type: "warning",
      confirmText: "OK",
      hideCancel: true,
    });
  };

  const closeConfirmation = () => {
    setConfirmationModal((prev) => ({ ...prev, isOpen: false }));
  };

  const handleConfirmationAction = () => {
    if (confirmationModal.onConfirm) {
      confirmationModal.onConfirm();
    }
    closeConfirmation();
  };

  useEffect(() => {
    setDelayFormStageIndex(null);
    setDelayReasonDraft('');
  }, [selectedJobId, currentJob?.id]);

  /** Tier 4/5 may start/end all service steps for the job (backend enforces location + notifications). */
  const viewerBulkTier = useMemo(() => {
    try {
      const u = JSON.parse(localStorage.getItem('userData') || '{}');
      return Number(u.tier_level ?? u.tierLevel ?? u.tier ?? 0);
    } catch {
      return 0;
    }
  }, []);
  const relaxBulkAssignment = viewerBulkTier === 4 || viewerBulkTier === 5;

  const currentStaffId = useMemo(() => {
    try {
      const u = JSON.parse(localStorage.getItem('userData') || '{}');
      return u.staff_id ?? u.staffId ?? u.id ?? null;
    } catch {
      return null;
    }
  }, []);

  // Compute job summary locally
  const computeSummaryFromJob = useCallback((job) => {
    if (!job) return null;
    const allSteps = [];

    if (Array.isArray(job.services)) {
      for (const service of job.services) {
        if (Array.isArray(service?.steps)) {
          allSteps.push(...service.steps);
        }
      }
    }

    ['pre_job_steps', 'recheck_steps', 'reimage_steps'].forEach(key => {
      if (Array.isArray(job[key])) {
        allSteps.push(...job[key]);
      }
    });

    let totalSteps = 0;
    let completed = 0;
    let totalDurationMinutes = 0;

    for (const s of allSteps) {
      const nm = s.name || s.step_name || '';
      // Re-image is optional: never required for Complete Job / timeline totals
      if (isReimageStepName(nm)) {
        continue;
      }
      totalSteps += 1;
      const isDone = !!s?.timing?.completed_at ||
        String(s?.status || '').toLowerCase() === 'done' ||
        String(s?.status || '').toLowerCase() === 'completed';
      if (isDone) completed += 1;
      if (s?.timing?.duration_minutes) {
        totalDurationMinutes += Number(s.timing.duration_minutes) || 0;
      }
    }

    return {
      total_steps: totalSteps,
      completed_steps: completed,
      pending_steps: Math.max(0, totalSteps - completed),
      total_duration_minutes: totalDurationMinutes,
      total_duration_hours: (totalDurationMinutes / 60).toFixed(2)
    };
  }, []);

  const fetchMyData = useCallback(async () => {
    try {
      setLoading(true);
      const token = localStorage.getItem('accessToken');
      const [jobsRes, statsRes] = await Promise.allSettled([
        axios.get(`${API_URL}/tier4/jobs/my-assigned`, {
          headers: { Authorization: `Bearer ${token}` }
        }),
        axios.get(`${API_URL}/tier4/jobs/stats/my-jobs`, {
          headers: { Authorization: `Bearer ${token}` }
        })
      ]);

      if (jobsRes.status === 'fulfilled') {
        setAssignedJobs(jobsRes.value.data?.jobs || []);
      }

      if (statsRes.status === 'fulfilled') {
        setJobStats(statsRes.value.data?.stats || null);
      }

      setLoading(false);
    } catch (err) {
      console.error('Error fetching data:', err);
      setLoading(false);
    }
  }, []);

  const fetchJobDetails = useCallback(async (jobId, skipLoading = false) => {
    try {
      if (!skipLoading) {
        setJobDetailsLoading(true);
      }
      const token = localStorage.getItem('accessToken');

      try {
        const [detailsResponse, summaryResponse] = await Promise.all([
          axios.get(`${API_URL}/tier4/jobs/${jobId}/details`, {
            headers: { Authorization: `Bearer ${token}` }
          }),
          axios.get(`${API_URL}/tier4/jobs/${jobId}/summary`, {
            headers: { Authorization: `Bearer ${token}` }
          }).catch(() => ({ data: {} })),
        ]);
        const jobData = detailsResponse.data?.job || null;
        setCurrentJob(jobData);
        setJobSummary(computeSummaryFromJob(jobData));
        const apiSummary = summaryResponse.data?.summary || null;
        if (
          apiSummary &&
          (apiSummary.total_steps > 0 ||
            apiSummary.total_duration_minutes > 0 ||
            (apiSummary.buffer_time_minutes != null && apiSummary.buffer_time_minutes > 0))
        ) {
          setJobSummary(apiSummary);
        }
      } catch (err) {
        if (err.response?.status === 404 || err.response?.status === 403) {
          const basicRes = await axios.get(`${API_URL}/tier4/jobs/${jobId}`, {
            headers: { Authorization: `Bearer ${token}` }
          });
          const base = basicRes.data?.job || basicRes.data || null;
          if (base) {
            setCurrentJob({
              ...base,
              services: [],
              services_by_category: {},
              category_order: [],
              pre_job_steps: [],
              recheck_steps: [],
              reimage_steps: [],
              stages: Array.isArray(base.stages) ? base.stages : [],
              vehicles: base.vehicles || {
                plate_number: base.plate_number || base.registration_number || null,
                registration_number: base.registration_number || base.plate_number || null,
                make: base.make || null,
                model: base.model || null,
                year: base.year || null,
                color: base.color || null
              }
            });
          }
        }
        try {
          const summaryResponse = await axios.get(`${API_URL}/tier4/jobs/${jobId}/summary`, {
            headers: { Authorization: `Bearer ${token}` }
          });
          const apiSummary = summaryResponse.data?.summary || null;
          if (
            apiSummary &&
            (apiSummary.total_steps > 0 ||
              apiSummary.total_duration_minutes > 0 ||
              (apiSummary.buffer_time_minutes != null && apiSummary.buffer_time_minutes > 0))
          ) {
            setJobSummary(apiSummary);
          }
        } catch {
          /* keep computed summary */
        }
      }

      if (!skipLoading) {
        setJobDetailsLoading(false);
      }
    } catch (error) {
      console.error('Error fetching job details:', error);
      if (!skipLoading) {
        setJobDetailsLoading(false);
      }
    }
  }, [computeSummaryFromJob]);

  useEffect(() => {
    const user = JSON.parse(localStorage.getItem('userData') || '{}');
    setUserLocation(user.location_name || 'Location Not Set');
    setUserLocationId(user.location_id || user.locationId || null);
    fetchMyData();
  }, [fetchMyData]);

  // Open create job modal when navigating from dashboard with ?openCreate=1
  useEffect(() => {
    const openCreate = searchParams.get('openCreate');
    if (openCreate === '1') {
      setShowDirectJobForm(true);
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  // Restore Current Job from ?jobId= on load / refresh (dashboard links and View/Start actions).
  const restoredUrlJobIdRef = useRef(null);
  useEffect(() => {
    if (loading) return;
    const raw = searchParams.get('jobId') || searchParams.get('id');
    if (!raw) {
      restoredUrlJobIdRef.current = null;
      return;
    }
    if (restoredUrlJobIdRef.current === String(raw)) return;
    restoredUrlJobIdRef.current = String(raw);
    const linked = assignedJobs.find((j) => String(j.id) === String(raw));
    const resolvedJobId = linked ? linked.id : raw;
    setSelectedJobId(resolvedJobId);
    void fetchJobDetails(resolvedJobId);
    setActiveTab('current-job');
  }, [loading, assignedJobs, searchParams, fetchJobDetails]);

  // Live net job time (wall clock minus inter-step buffer); buffer shown separately
  useEffect(() => {
    if (!currentJob) {
      setLiveElapsedMinutes(0);
      setLiveBufferMinutes(0);
      return;
    }

    const statusNorm = String(currentJob.status || '')
      .trim()
      .toLowerCase()
      .replace(/\s+/g, '_');
    // waiting = between steps; job clock must keep running
    const isLiveOpen = statusNorm === 'in_progress' || statusNorm === 'waiting';

    if (currentJob.status === 'completed') {
      let storedDuration = 0;
      let storedBuffer = 0;
      if (currentJob.details) {
        try {
          const details = typeof currentJob.details === 'string' 
            ? JSON.parse(currentJob.details) 
            : currentJob.details;
          storedDuration = details.total_duration_minutes || 0;
          storedBuffer = Number(details.buffer_time_minutes) || 0;
        } catch {
          // Ignore parsing errors
        }
      }
      setLiveElapsedMinutes(storedDuration);
      setLiveBufferMinutes(storedBuffer);
      return;
    }

    if (!isLiveOpen) {
      setLiveElapsedMinutes(0);
      setLiveBufferMinutes(0);
      return;
    }

    const startTime = getJobStartTime(currentJob);
    if (!startTime) {
      setLiveElapsedMinutes(0);
      setLiveBufferMinutes(0);
      return;
    }

    const calculateElapsed = () => {
      const start = new Date(startTime);
      const now = new Date();
      const wallMinutes = Math.max(0, Math.floor((now - start) / 60000));
      const { bufferMinutesTotal } = computeServiceStepBufferFromJob(currentJob, now);
      setLiveBufferMinutes(bufferMinutesTotal);
      setLiveElapsedMinutes(Math.max(0, wallMinutes - bufferMinutesTotal));
    };

    calculateElapsed();
    const interval = setInterval(calculateElapsed, 1000);
    return () => clearInterval(interval);
  }, [currentJob]);

  const selectedJobIdRef = useRef(null);
  selectedJobIdRef.current = selectedJobId;

  const fetchJobDetailsRef = useRef(fetchJobDetails);
  fetchJobDetailsRef.current = fetchJobDetails;

  const refreshMyDataSilent = useCallback(async () => {
    try {
      const token = localStorage.getItem('accessToken');
      const [jobsRes, statsRes] = await Promise.allSettled([
        axios.get(`${API_URL}/tier4/jobs/my-assigned`, {
          headers: { Authorization: `Bearer ${token}` }
        }),
        axios.get(`${API_URL}/tier4/jobs/stats/my-jobs`, {
          headers: { Authorization: `Bearer ${token}` }
        })
      ]);

      if (jobsRes.status === 'fulfilled') {
        setAssignedJobs(jobsRes.value.data?.jobs || []);
      }

      if (statsRes.status === 'fulfilled') {
        setJobStats(statsRes.value.data?.stats || null);
      }
    } catch (err) {
      console.error('Error silent-refreshing jobs list:', err);
    }
  }, []);

  useSilentPoll(() => {
    refreshMyDataSilent();
    const jid = selectedJobIdRef.current;
    if (jid) fetchJobDetailsRef.current(jid, true);
  }, REFRESH_INTERVALS.OPERATIONAL);

  const handleJobSelect = async (jobId) => {
    setSelectedJobId(jobId);
    setActiveTab('current-job');
    syncJobSelectionToUrl(jobId, 'current-job');
    await fetchJobDetails(jobId);
  };

  const startJob = async (jobId) => {
    const jobRow = assignedJobs.find((j) => String(j.id) === String(jobId));
    if (!canViewerStartJobFromList(jobRow, currentStaffId)) {
      showError('Cannot start job', 'Only the staff assigned to the Receiving step can start this job.');
      return;
    }

    setStartingJobId(jobId);
    try {
      setSelectedJobId(jobId);
      syncJobSelectionToUrl(jobId, 'current-job');
      setJobDetailsLoading(true);

      const token = localStorage.getItem('accessToken');
      await axios.patch(
        `${API_URL}/tier4/jobs/${jobId}/status`,
        { status: 'in_progress' },
        { headers: { Authorization: `Bearer ${token}` } }
      );

      await fetchJobDetails(jobId, true);
      await fetchMyData();
      setActiveTab('current-job');
    } catch (error) {
      console.error('Error starting job:', error);
      showError("Error", 'Error starting job: ' + (error.response?.data?.message || error.message));
    } finally {
      setJobDetailsLoading(false);
      setStartingJobId(null);
    }
  };

  const applyOptimisticStepStart = (jobId, step, service, stageIndex) => {
    const now = new Date().toISOString();
    const stepName = step?.name || step?.step_name || '';
    const shouldAutoStartJob =
      stageIndex !== null &&
      isReceivedStepName(stepName) &&
      canViewerStartJobFromList(currentJob, currentStaffId);

    setCurrentJob((prev) => {
      if (!prev) return prev;

      let details = prev.details;
      if (typeof details === 'string') {
        try {
          details = JSON.parse(details);
        } catch {
          details = {};
        }
      }
      const statusLower = String(prev.status || '').toLowerCase().replace(/\s+/g, '_');
      const newStatus = shouldAutoStartJob &&
        (statusLower === 'pending' || statusLower === 'waiting' || statusLower === 'not_started' || !statusLower)
          ? 'in_progress'
          : (statusLower === 'waiting' ? 'in_progress' : prev.status);

      let next = { ...prev, status: newStatus };
      if (shouldAutoStartJob) {
        next.details = applyOptimisticJobStartDetails(details, now, prev.created_at);
      }

      if (stageIndex !== null) {
        next = applyOptimisticStageStepTiming(next, {
          stageIndex,
          stepName,
          newStatus: 'In Progress',
          nowIso: now,
        });
      } else if (service) {
        next = mapStepsInJobForService(next, service, (s) => {
          const nm = s?.name || s?.step_name || '';
          if (stepName && nm !== stepName) return s;
          return {
            ...s,
            status: 'In Progress',
            assignment: s.assignment
              ? { ...s.assignment, status: 'in_progress' }
              : s.assignment,
            timing: { ...(s.timing || {}), started_at: now, completed_at: null },
          };
        });
      }

      return next;
    });

    if (shouldAutoStartJob) {
      setAssignedJobs((prev) =>
        prev.map((j) => {
          if (String(j.id) !== String(jobId)) return j;
          const statusLower = String(j.status || '').toLowerCase().replace(/\s+/g, '_');
          if (statusLower !== 'pending' && statusLower !== 'waiting' && statusLower !== 'not_started' && statusLower) return j;
          return { ...j, status: 'in_progress', can_start_job: false };
        })
      );
    } else {
      setAssignedJobs((prev) =>
        prev.map((j) => {
          if (String(j.id) !== String(jobId)) return j;
          const statusLower = String(j.status || '').toLowerCase().replace(/\s+/g, '_');
          if (statusLower === 'waiting') return { ...j, status: 'in_progress' };
          return j;
        })
      );
    }
  };

  const startStepTimer = async (step, service, stageIndex = null, batchOpts = {}) => {
    const skipRefetch = batchOpts.skipRefetch === true;
    const silent = batchOpts.silent === true;
    const isBulkOperation = batchOpts.isBulkOperation === true;
    try {
      // Use currentJob.id as fallback if selectedJobId is not set
      const jobId = selectedJobId || currentJob?.id;
      
      if (!jobId) {
        console.error('Error: No job selected (selectedJobId:', selectedJobId, 'currentJob?.id:', currentJob?.id, ')');
        if (!silent) showError("Error", 'No job selected. Please select a job first.');
        return false;
      }

      const waitingBlockedMsg = getJobWaitingBlockedMessage(currentJob);
      if (waitingBlockedMsg) {
        if (!silent) showJobWaitingModal();
        return false;
      }

      const isServiceStep = stageIndex === null && !!service;
      if (isServiceStep) {
        const serviceWorkBlockedMsg = getServiceWorkBlockedMessage(currentJob);
        if (serviceWorkBlockedMsg) {
          if (!silent) showError('Cannot start step', serviceWorkBlockedMsg);
          return false;
        }
      }

      const isRecheckStep = stageIndex !== null && isRecheckStepName(step.name || step.step_name);
      if (isRecheckStep) {
        const postJobWorkBlockedMsg = getPostJobWorkBlockedMessage(currentJob);
        if (postJobWorkBlockedMsg) {
          if (!silent) showError('Cannot start step', postJobWorkBlockedMsg);
          return false;
        }
      }
      
      const token = localStorage.getItem('accessToken');
      // For stages (pre-job, recheck, reimage), use stageIndex if provided, otherwise use step.stage_index or step.step_order
      const stepIndexValue = stageIndex !== null ? stageIndex : (step.stage_index ?? step.step_index ?? step.step_order ?? 0);

      if (!skipRefetch) {
        applyOptimisticStepStart(jobId, step, service, stageIndex);
      }
      
      await axios.post(
        `${API_URL}/tier4/jobs/${jobId}/steps/start`,
        {
          jobId: jobId,
          stepName: step.name || step.step_name,
          serviceName: service ? service.name : undefined,
          stepIndex: stepIndexValue,
          isStage: stageIndex !== null,
          isBulkOperation,
        },
        { headers: { Authorization: `Bearer ${token}` } }
      );

      // Update selectedJobId if it wasn't set
      if (!selectedJobId && jobId) {
        setSelectedJobId(jobId);
      }

      if (!skipRefetch) {
        setStepTimerRunning({
          serviceId: service ? service.id : `stage-${stepIndexValue}`,
          stepIndex: stepIndexValue
        });
        await fetchJobDetails(jobId, true);
        refreshMyDataSilent();
      }
      return true;
    } catch (error) {
      console.error('Error starting step timer:', error);
      if (!skipRefetch && (selectedJobId || currentJob?.id)) {
        await fetchJobDetails(selectedJobId || currentJob?.id, true);
      }
      if (!silent) {
        showError("Error", 'Failed to start step timer: ' + (error.response?.data?.message || error.message));
      }
      return false;
    }
  };

  const endStepTimer = async (step, service, stageIndex = null, batchOpts = {}) => {
    const skipRefetch = batchOpts.skipRefetch === true;
    const silent = batchOpts.silent === true;
    const isBulkOperation = batchOpts.isBulkOperation === true;
    try {
      // Use currentJob.id as fallback if selectedJobId is not set
      const jobId = selectedJobId || currentJob?.id;
      
      if (!jobId) {
        console.error('Error: No job selected (selectedJobId:', selectedJobId, 'currentJob?.id:', currentJob?.id, ')');
        if (!silent) showError("Error", 'No job selected. Please select a job first.');
        return false;
      }
      
      const token = localStorage.getItem('accessToken');
      // For stages (pre-job, recheck, reimage), use stageIndex if provided, otherwise use step.stage_index or step.step_order
      const stepIndexValue = stageIndex !== null ? stageIndex : (step.stage_index ?? step.step_index ?? step.step_order ?? 0);
      
      await axios.post(
        `${API_URL}/tier4/jobs/${jobId}/steps/end`,
        {
          jobId: jobId,
          stepName: step.name || step.step_name,
          serviceName: service ? service.name : undefined,
          stepIndex: stepIndexValue,
          isStage: stageIndex !== null,
          isBulkOperation,
        },
        { headers: { Authorization: `Bearer ${token}` } }
      );

      // Update selectedJobId if it wasn't set
      if (!selectedJobId && jobId) {
        setSelectedJobId(jobId);
      }

      if (!skipRefetch) {
        setStepTimerRunning(null);
        await fetchJobDetails(jobId, true);
      }
      return true;
    } catch (error) {
      console.error('Error ending step timer:', error);
      if (!silent) {
        showError("Error", 'Failed to end step timer: ' + (error.response?.data?.message || error.message));
      }
      return false;
    }
  };

  const computeServiceWorkBulkStats = (service) => {
    let canStartCount = 0;
    let canEndCount = 0;
    if (!service?.steps?.length) return { canStartCount: 0, canEndCount: 0 };
    const serviceWorkAllowed = isServiceWorkAllowed(currentJob);
    for (const step of service.steps) {
      if (!isStepAssignedToCurrentViewer(step, service, currentJob)) continue;
      if (isWorkTimelineStepCompleted(step)) continue;
      const hasBackendAssignment = !!(step.assignment && step.assignment.id);
      const canStart = !!service || hasBackendAssignment;
      if (!canStart) continue;
      if (isWorkTimelineStepRunning(step)) canEndCount += 1;
      else if (serviceWorkAllowed) canStartCount += 1;
    }
    return { canStartCount, canEndCount, serviceWorkBlocked: !serviceWorkAllowed };
  };

  const startAllWorkStepTimersForService = async (service, rowKey) => {
    const jobId = selectedJobId || currentJob?.id;
    if (!jobId || !currentJob || currentJob.status === 'completed' || !service?.steps?.length) return;

    // Waiting = idle between steps; do not block bulk start (same as individual Start).
    const serviceWorkBlockedMsg = getServiceWorkBlockedMessage(currentJob);
    if (serviceWorkBlockedMsg) {
      showError('Cannot start service steps', serviceWorkBlockedMsg);
      return;
    }

    setBulkServiceBusyKey(`start:${rowKey}`);
    try {
      const toStart = [];
      for (const step of service.steps) {
        if (!isStepAssignedToCurrentViewer(step, service, currentJob)) continue;
        if (isWorkTimelineStepCompleted(step)) continue;
        if (isWorkTimelineStepRunning(step)) continue;
        const hasBackendAssignment = !!(step.assignment && step.assignment.id);
        const canStart = !!service || hasBackendAssignment;
        if (!canStart) continue;
        toStart.push(step);
      }

      const nameSet = new Set(toStart.map((s) => s.name || s.step_name).filter(Boolean));
      if (nameSet.size > 0) {
        const now = new Date().toISOString();
        setCurrentJob((prev) =>
          mapStepsInJobForService(prev, service, (step) => {
            const nm = step.name || step.step_name;
            if (!nm || !nameSet.has(nm)) return step;
            return {
              ...step,
              status: 'In Progress',
              assignment: step.assignment
                ? { ...step.assignment, status: 'in_progress' }
                : step.assignment,
              timing: { ...(step.timing || {}), started_at: now, completed_at: null },
            };
          })
        );
      }

      const results = await Promise.all(
        toStart.map((step) => startStepTimer(step, service, null, { skipRefetch: true, silent: true, isBulkOperation: true }))
      );
      const started = results.filter(Boolean).length;
      const failed = results.length - started;

      setStepTimerRunning(null);
      await fetchJobDetails(jobId, true);
      const label = service.name ? `"${service.name}"` : 'This service';
      if (started > 0 && failed === 0) {
        showSuccess('Started', started === 1 ? `Started 1 step for ${label}.` : `Started ${started} steps for ${label}.`);
      } else if (started > 0 && failed > 0) {
        showSuccess('Partial', `Started ${started} step(s) for ${label}. ${failed} could not be started.`);
      } else if (failed > 0) {
        showError('Could not start', `No steps were started for ${label}. Check assignments or try individual Start.`);
      } else {
        showError(
          'Nothing to start',
          `No steps to start for ${label} (not assigned to you, already running, or completed).`
        );
      }
    } finally {
      setBulkServiceBusyKey(null);
    }
  };

  const endAllWorkStepTimersForService = async (service, rowKey) => {
    const jobId = selectedJobId || currentJob?.id;
    if (!jobId || !currentJob || currentJob.status === 'completed' || !service?.steps?.length) return;
    setBulkServiceBusyKey(`end:${rowKey}`);
    try {
      const toEnd = [];
      for (const step of service.steps) {
        if (!isStepAssignedToCurrentViewer(step, service, currentJob)) continue;
        if (isWorkTimelineStepCompleted(step)) continue;
        if (!isWorkTimelineStepRunning(step)) continue;
        toEnd.push(step);
      }

      const nameSet = new Set(toEnd.map((s) => s.name || s.step_name).filter(Boolean));
      if (nameSet.size > 0) {
        const now = new Date().toISOString();
        setCurrentJob((prev) =>
          mapStepsInJobForService(prev, service, (step) => {
            const nm = step.name || step.step_name;
            if (!nm || !nameSet.has(nm)) return step;
            const startedAt = step.timing?.started_at;
            let duration_minutes;
            if (startedAt) {
              duration_minutes = Math.max(1, Math.round((new Date(now) - new Date(startedAt)) / 60000));
            }
            return {
              ...step,
              status: 'Completed',
              assignment: step.assignment
                ? { ...step.assignment, status: 'completed' }
                : step.assignment,
              timing: {
                ...(step.timing || {}),
                started_at: startedAt || step.timing?.started_at,
                completed_at: now,
                duration_minutes: duration_minutes ?? step.timing?.duration_minutes,
              },
            };
          })
        );
      }

      const results = await Promise.all(
        toEnd.map((step) => endStepTimer(step, service, null, { skipRefetch: true, silent: true, isBulkOperation: true }))
      );
      const ended = results.filter(Boolean).length;
      const failed = results.length - ended;

      if (ended > 0) {
        try {
          const token = localStorage.getItem('accessToken');
          await axios.post(
            `${API_URL}/tier4/jobs/${jobId}/steps/bulk-finalize`,
            {},
            { headers: { Authorization: `Bearer ${token}` } }
          );
        } catch (finalizeErr) {
          console.error('Bulk finalize notifications:', finalizeErr);
        }
      }

      setStepTimerRunning(null);
      await fetchJobDetails(jobId, true);
      const label = service.name ? `"${service.name}"` : 'This service';
      if (ended > 0 && failed === 0) {
        showSuccess('Ended', ended === 1 ? `Ended 1 step for ${label}.` : `Ended ${ended} steps for ${label}.`);
      } else if (ended > 0 && failed > 0) {
        showSuccess('Partial', `Ended ${ended} step(s) for ${label}. ${failed} could not be ended.`);
      } else if (failed > 0) {
        showError('Could not end', `No in-progress steps were ended for ${label}.`);
      } else {
        showError(
          'Nothing to end',
          `No in-progress steps assigned to you for ${label}.`
        );
      }
    } finally {
      setBulkServiceBusyKey(null);
    }
  };

  const renderServiceBulkControls = (service, rowKey) => {
    if (!relaxBulkAssignment) return null;
    if (!service?.steps?.length || currentJob?.status === 'completed') return null;
    const { canStartCount, canEndCount } = computeServiceWorkBulkStats(service);
    const busyStart = bulkServiceBusyKey === `start:${rowKey}`;
    const busyEnd = bulkServiceBusyKey === `end:${rowKey}`;
    const thisBusy = busyStart || busyEnd;
    const startAllDisabled = thisBusy || canStartCount === 0;
    return (
      <div
        className={CRM_JOB_BULK_CONTROLS}
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 6,
          flexWrap: 'wrap',
        }}
        title="Start or end all work steps for this service (your assignments only)."
      >
        <button
          type="button"
          onClick={() => {
            startAllWorkStepTimersForService(service, rowKey);
          }}
          disabled={startAllDisabled}
          style={{
            padding: '4px 8px',
            background: startAllDisabled ? '#e2e8f0' : '#3b82f6',
            color: startAllDisabled ? '#94a3b8' : '#ffffff',
            border: 'none',
            borderRadius: 6,
            fontSize: 10,
            fontWeight: 600,
            cursor: startAllDisabled ? 'not-allowed' : 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: 3,
            opacity: busyStart ? 0.75 : 1,
          }}
        >
          <FiPlay size={10} />
          {busyStart ? 'Starting…' : 'Start all'}
        </button>
        <button
          type="button"
          onClick={() => endAllWorkStepTimersForService(service, rowKey)}
          disabled={thisBusy || canEndCount === 0}
          style={{
            padding: '4px 8px',
            background: canEndCount === 0 ? '#e2e8f0' : '#10b981',
            color: canEndCount === 0 ? '#94a3b8' : '#ffffff',
            border: 'none',
            borderRadius: 6,
            fontSize: 10,
            fontWeight: 600,
            cursor: thisBusy || canEndCount === 0 ? 'not-allowed' : 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: 3,
            opacity: busyEnd ? 0.75 : 1,
          }}
        >
          <FiSquare size={10} />
          {busyEnd ? 'Ending…' : 'End all'}
        </button>
      </div>
    );
  };

  const handleCompleteJob = async () => {
    if (!selectedJobId || !currentJob) return;
    if (!jobSummary) {
      showError('Please wait', 'Job summary is still loading.');
      return;
    }
    if (jobSummary.total_steps > 0 && jobSummary.completed_steps < jobSummary.total_steps) {
      showError('Steps incomplete', 'Complete every service timeline step before completing the job.');
      return;
    }

    requestConfirmation({
      title: "Complete Job",
      message: "Are you sure you want to complete this job?\n\nA notification will be sent to managers (Tier 1, 2, 3) to finalize the billing.",
      onConfirm: async () => {
        try {
          const token = localStorage.getItem('accessToken');
          const response = await axios.post(
            `${API_URL}/tier4/jobs/${selectedJobId}/complete`,
            {},
            { headers: { Authorization: `Bearer ${token}` } }
          );

          if (response.data.success) {
            showSuccess("Success", 'Job completed successfully!\n\n✅ A notification has been sent to managers (Tier 1, 2, 3) to finalize the billing.');
            await fetchJobDetails(selectedJobId);
            await fetchMyData();
          }
        } catch (error) {
          console.error('Error completing job:', error);
          showError("Error", 'Failed to complete job: ' + (error.response?.data?.message || error.message));
        }
      },
      type: "default"
    });
  };

  const updateStageStatus = async (stageIndex, newStatus, delayReasonText) => {
    const jobId = selectedJobId || currentJob?.id;

    if (!jobId) {
      showError('Error', 'No job selected');
      return;
    }

    if (stageIndex === null || stageIndex === undefined || stageIndex < 0) {
      showError('Error', 'Invalid step');
      return;
    }

    if (isJobWaitingStatus(currentJob)) {
      showJobWaitingModal();
      return;
    }

    const stageRow = currentJob?.stages?.[stageIndex];
    if (stageRow && isRecheckStepName(stageRow.name)) {
      const postJobBlocked = getPostJobWorkBlockedMessage(currentJob);
      if (postJobBlocked) {
        showError('Cannot update step', postJobBlocked);
        return;
      }
    }

    try {
      if (newStatus === 'Delayed') setDelaySubmitting(true);

      setCurrentJob((prev) =>
        applyOptimisticStageStepTiming(prev, {
          stageIndex,
          stepName: prev?.stages?.[stageIndex]?.name || '',
          newStatus,
        })
      );

      const token = localStorage.getItem('accessToken');
      const url = `${API_URL}/tier4/jobs/${jobId}/stages/status`;

      const body = { stageIndex, status: newStatus };
      if (newStatus === 'Delayed') {
        body.delay_minutes = 15;
        const trimmed = delayReasonText != null ? String(delayReasonText).trim() : '';
        if (trimmed) body.delay_reason = trimmed;
      }

      await axios.patch(url, body, { headers: { Authorization: `Bearer ${token}` } });

      if (!selectedJobId && jobId) {
        setSelectedJobId(jobId);
      }

      await fetchJobDetails(jobId, true);
      if (newStatus === 'Delayed') {
        setDelayFormStageIndex(null);
        setDelayReasonDraft('');
        showSuccess('Delay reported', 'Reason saved. Managers and supervisors have been notified.');
      }
    } catch (error) {
      console.error('Error updating stage status:', error);
      showError('Error', error.response?.data?.message || 'Failed to update stage status');
    } finally {
      if (newStatus === 'Delayed') setDelaySubmitting(false);
    }
  };

  const handleWaiveReimage = async (stageIndex) => {
    const jobId = selectedJobId || currentJob?.id;
    if (!jobId || stageIndex === null || stageIndex === undefined || stageIndex < 0) return;
    setWaivingReimageStageIdx(stageIndex);
    try {
      const token = localStorage.getItem('accessToken');
      await axios.post(
        `${API_URL}/tier4/jobs/${jobId}/stages/reimage-waive`,
        { stageIndex },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      showSuccess('Updated', 'Re-image marked as not needed.');
      if (!selectedJobId && jobId) {
        setSelectedJobId(jobId);
      }
      await fetchJobDetails(jobId, true);
    } catch (error) {
      showError('Error', error.response?.data?.message || error.message);
    } finally {
      setWaivingReimageStageIdx(null);
    }
  };

  const filteredJobs = assignedJobs.filter(job => {
    const q = search.trim().toLowerCase();
    if (q) {
      const matchesSearch = (
        (job.job_code || "").toLowerCase().includes(q) ||
        (job.customers?.name || "").toLowerCase().includes(q) ||
        (job.vehicle || "").toLowerCase().includes(q) ||
        (job.bays?.name || "").toLowerCase().includes(q)
      );
      if (!matchesSearch) return false;
    }

    if (filter !== 'all') {
      const jobStatus = String(job.status || '').toLowerCase().replace(/\s+/g, '_');
      if (filter === 'not_started') {
        if (jobStatus !== 'not_started' && jobStatus !== 'pending' && jobStatus) return false;
      } else if (jobStatus !== filter) {
        return false;
      }
    }

    if (!timestampInDateRange(job.created_at, filterJobDateFrom, filterJobDateTo)) return false;
    return true;
  });

  const getAssignedJobStatusColor = (status) => {
    const s = (status || "").toLowerCase().replace(/\s+/g, "_");
    if (s === "completed") return "#16A34A";
    if (s === "in_progress") return theme.primary;
    if (s === "not_started" || s === "pending") return "#9CA3AF";
    if (s === "waiting") return "#64748B";
    if (s === "delayed") return theme.error;
    return theme.textSecondary;
  };

  const formatAssignedStatusLabel = (status) => {
    return formatJobStatusLabel(status);
  };

  const totalAssigned = assignedJobs.length;
  const completed = assignedJobs.filter(j => j.status === 'completed').length;
  const inProgress = assignedJobs.filter(j => j.status === 'in_progress').length;
  const pending = assignedJobs.filter(j => {
    const s = String(j.status || '').toLowerCase().replace(/\s+/g, '_');
    return s === 'pending' || s === 'not_started' || !s;
  }).length;
  const completionRateDisplay =
    jobStats?.completion_rate != null && jobStats.completion_rate !== ''
      ? `${jobStats.completion_rate}%`
      : totalAssigned > 0
        ? `${((completed / totalAssigned) * 100).toFixed(2)}%`
        : '0%';

  /** Every required timeline step must be done before completing the job (re-image is optional). */
  const allTimelineStepsComplete = useMemo(() => {
    if (!jobSummary) return false;
    const { total_steps: total, completed_steps: done } = jobSummary;
    if (total <= 0) return true;
    return done >= total;
  }, [jobSummary]);

  const formatTime = (date) => {
    if (!date) return '-';
    return new Date(date).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  };

  const formatDuration = (minutes) => {
    if (!minutes) return '-';
    const hours = Math.floor(minutes / 60);
    const mins = minutes % 60;
    return hours > 0 ? `${hours}h ${mins}m` : `${mins}m`;
  };

  // Calculate job start time for live timer
  const getJobStartTime = (job) => {
    if (!job) return null;
    
    // PRIMARY: Use stored job_start_time from details (set when job status changed to in_progress)
    if (job.details?.job_start_time) {
      return job.details.job_start_time;
    }
    
    // Try to parse details if it's a string
    if (job.details && typeof job.details === 'string') {
      try {
        const parsedDetails = JSON.parse(job.details);
        if (parsedDetails.job_start_time) {
          return parsedDetails.job_start_time;
        }
      } catch {
        // Ignore parsing errors
      }
    }
    
    // FALLBACK: Find earliest step started_at (for older jobs without stored start time)
    let earliestStepTime = null;
    
    const checkSteps = (steps) => {
      if (Array.isArray(steps)) {
        steps.forEach(step => {
          if (step?.timing?.started_at) {
            const stepTime = new Date(step.timing.started_at);
            if (!earliestStepTime || stepTime < earliestStepTime) {
              earliestStepTime = stepTime;
            }
          }
        });
      }
    };
    
    // Check all step types
    if (job.pre_job_steps) checkSteps(job.pre_job_steps);
    if (job.recheck_steps) checkSteps(job.recheck_steps);
    if (job.reimage_steps) checkSteps(job.reimage_steps);
    if (job.services) {
      job.services.forEach(service => {
        if (service.steps) checkSteps(service.steps);
      });
    }
    if (job.services_by_category) {
      Object.values(job.services_by_category).forEach(services => {
        services.forEach(service => {
          if (service.steps) checkSteps(service.steps);
        });
      });
    }
    
    // Return earliest step time, or updated_at if in_progress, or created_at
    if (earliestStepTime) {
      return earliestStepTime.toISOString();
    }
    
    // Check if job has started (in progress or waiting between steps)
    const statusNorm = String(job.status || '')
      .trim()
      .toLowerCase()
      .replace(/\s+/g, '_');
    const hasStarted = statusNorm === 'in_progress' || statusNorm === 'waiting';
    
    if (hasStarted && job.updated_at) {
      return job.updated_at;
    }
    
    return job.created_at || null;
  };

  const renderStepItem = (step, stepIdx, service = null, isStage = false, stageIndex = null) => {
    const stepName = step.name || step.step_name || '';
    const isReimageStage = isStage && isReimageStepName(stepName);
    const isRecheckStep = isStage && isRecheckStepName(stepName);
    const jobWaitingBlockedMsg = getJobWaitingBlockedMessage(currentJob);
    const postJobWorkBlockedMsg = isRecheckStep ? getPostJobWorkBlockedMessage(currentJob) : null;
    const stageControlsBlockedMsg = jobWaitingBlockedMsg || postJobWorkBlockedMsg;
    const postJobDropdownDisabled = !!stageControlsBlockedMsg;
    const isWaived = String(step?.status || '') === 'Not Needed';
    const hasPreJobImages = !!currentJob?.has_pre_job_images;
    const hasPostJobImages = !!currentJob?.has_post_job_images;
    const hasReceivingImages = !!currentJob?.has_receiving_images;
    const imagesRequired = jobRequiresStageImages(currentJob);
    const mandatoryImagesMessage = getMandatoryStepImageMessage(
      isStage,
      stepName,
      hasPreJobImages,
      hasPostJobImages,
      hasReceivingImages,
      imagesRequired
    );
    const needsMandatoryImages = !!mandatoryImagesMessage;
    const stepNameForStage = step.name || step.step_name || '';
    const serviceNameForStage = service?.name || step.service_name || null;
    const resolvedStageIndex = resolveStageIndexInJob(currentJob?.stages, {
      isStage,
      stageIndex,
      stepName: stepNameForStage,
      serviceName: serviceNameForStage,
    });
    const stepTiming = resolveStepTiming(step, currentJob?.stages, resolvedStageIndex);
    const st = String(step?.status || '').toLowerCase();
    const isCompletedRaw = !!stepTiming?.completed_at || st === 'done' || st === 'completed' || isWaived;
    const isCompleted = isCompletedRaw && !needsMandatoryImages;
    const isRunningByTiming =
      !isCompleted &&
      (!!(stepTiming?.started_at && !stepTiming?.completed_at) || st === 'in progress');
    const isAssignedToMe = isStepAssignedToCurrentViewer(step, service, currentJob);
    let viewerTier = 0;
    try {
      const u = JSON.parse(localStorage.getItem('userData') || '{}');
      viewerTier = Number(u.tier_level ?? u.tierLevel ?? u.tier ?? 0);
    } catch {
      viewerTier = 0;
    }
    const canWaiveReimage = canViewerWaiveReimage(currentJob);
    const derivedStatus = isWaived
      ? 'Not Needed'
      : needsMandatoryImages && (st === 'completed' || st === 'done')
        ? (isRunningByTiming ? 'In Progress' : (step.status || 'Waiting'))
      : (stepTiming?.completed_at ? 'Completed' : (stepTiming?.started_at ? 'In Progress' : step.status || 'Waiting'));

    const savedDelayReason = getLatestDelayReasonForStage(currentJob?.delays, resolvedStageIndex);
    const stageRowDelayed = currentJob?.stages?.[resolvedStageIndex]?.status === 'Delayed';
    const showDelayForm = delayFormStageIndex === resolvedStageIndex && resolvedStageIndex >= 0;

    return (
      <div key={`step-${stepIdx}-${step.id || stepIdx}`} style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '6px' }}>
      <div
        className={CRM_JOB_STEP_CARD}
        style={{
          display: 'grid',
          gridTemplateColumns: '28px 1fr',
          gap: '10px',
          padding: '10px 12px',
          background: isCompleted ? '#f0fdf4' : (isRunningByTiming ? '#fff7ed' : (isAssignedToMe ? '#eff6ff' : '#ffffff')),
          borderRadius: '8px',
          border: `1px solid ${isCompleted ? '#bbf7d0' : '#e2e8f0'}`,
          borderLeft: `4px solid ${isCompleted ? '#16a34a' : (isRunningByTiming ? '#f97316' : (isAssignedToMe ? theme.primary : '#cbd5e1'))}`,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'center', paddingTop: '3px' }}>
          {isCompleted ? (
            <FiCheckCircle size={16} color="#16a34a" />
          ) : isRunningByTiming ? (
            <div style={{ width: '12px', height: '12px', borderRadius: '50%', background: '#f97316', border: '2px solid white', boxShadow: '0 0 0 1px #fed7aa' }} />
          ) : isAssignedToMe ? (
            <div style={{ width: '12px', height: '12px', borderRadius: '50%', background: theme.primary, border: '2px solid white', boxShadow: '0 0 0 1px #fed7aa' }} />
          ) : (
            <div style={{ width: '12px', height: '12px', borderRadius: '50%', background: '#e2e8f0', border: '2px solid #fff' }} />
          )}
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', minWidth: 0 }}>
          <div className={CRM_JOB_STEP_HEADER} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '10px', flexWrap: 'wrap' }}>
            <div className={CRM_JOB_STEP_TITLE} style={{
              fontSize: '12px',
              color: theme.textPrimary,
              fontWeight: 600,
              lineHeight: 1.35,
              wordBreak: 'break-word',
              flex: '1 1 160px',
              minWidth: 0
            }}>
              {stepName}
            </div>

            <div className={CRM_JOB_STEP_ACTIONS} style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
              {step.assigned_staff && (
                <div style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '4px',
                  padding: '2px 6px',
                  background: '#f3f4f6',
                  borderRadius: '4px',
                  borderLeft: '2px solid #8b5cf6'
                }}>
                  <span style={{ fontSize: '10px' }}>👤</span>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '1px' }}>
                    <span style={{ fontSize: '10px', color: '#374151', fontWeight: 600 }}>{step.assigned_staff.name}</span>
                  </div>
                </div>
              )}

              {step.assigned_groups && step.assigned_groups.length > 0 && (
                <div style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '4px',
                  padding: '4px 6px',
                  background: '#fef3c7',
                  borderRadius: '4px',
                  borderLeft: '2px solid #f59e0b'
                }}>
                  {step.assigned_groups.map((group, idx) => (
                    <div key={idx} style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                        <span style={{ fontSize: '10px' }}>👥</span>
                        <span style={{ fontSize: '10px', color: '#92400e', fontWeight: 700 }}>
                          {group.group_name || group.group_id || 'Unknown Group'}
                        </span>
                      </div>
                      {group.members && group.members.length > 0 && (
                        <div style={{
                          fontSize: '9px',
                          color: '#78350f',
                          paddingLeft: '14px',
                          display: 'flex',
                          flexWrap: 'wrap',
                          gap: '4px'
                        }}>
                          {group.members.map((member, mIdx) => (
                            <span key={mIdx} style={{
                              background: '#fde68a',
                              padding: '1px 4px',
                              borderRadius: '3px',
                              whiteSpace: 'nowrap'
                            }}>
                              {member.name}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {isStage && isWaived && (
                <span style={{
                  padding: '2px 8px',
                  borderRadius: '4px',
                  fontSize: '10px',
                  fontWeight: 600,
                  background: '#e2e8f0',
                  color: '#475569',
                  whiteSpace: 'nowrap'
                }}>
                  Not needed
                </span>
              )}
              {isStage && !isWaived && (
                <select
                  value={derivedStatus}
                  onMouseDown={(e) => {
                    if (jobWaitingBlockedMsg) {
                      e.preventDefault();
                      showJobWaitingModal();
                    }
                  }}
                  onChange={(e) => {
                    if (jobWaitingBlockedMsg) {
                      showJobWaitingModal();
                      return;
                    }
                    if (postJobDropdownDisabled) return;
                    const v = e.target.value;
                    if (v === 'Delayed') {
                      if (stageIndex != null && stageIndex >= 0) {
                        setDelayFormStageIndex(stageIndex);
                        setDelayReasonDraft('');
                      }
                      return;
                    }
                    if (v === 'Completed' && needsMandatoryImages) {
                      showError('Upload required', mandatoryImagesMessage);
                      return;
                    }
                    updateStageStatus(stageIndex, v);
                  }}
                  style={{
                    padding: '2px 4px',
                    border: `1px solid ${theme.border}`,
                    borderRadius: '4px',
                    fontSize: '10px',
                    background: isAssignedToMe ? theme.background : '#f1f5f9',
                    cursor: isAssignedToMe ? (postJobDropdownDisabled ? 'not-allowed' : 'pointer') : 'not-allowed',
                    outline: 'none',
                    opacity: isAssignedToMe && !postJobDropdownDisabled ? 1 : 0.6
                  }}
                  disabled={
                    currentJob?.status === 'completed' ||
                    !isAssignedToMe ||
                    (!!postJobWorkBlockedMsg && !jobWaitingBlockedMsg)
                  }
                  title={stageControlsBlockedMsg || undefined}
                >
                  <option value="Waiting">Waiting</option>
                  <option value="In Progress">In Progress</option>
                  <option value="Completed">Completed</option>
                  <option value="Delayed">Delayed</option>
                </select>
              )}

              {isReimageStage && !isWaived && currentJob?.status !== 'completed' && canWaiveReimage && stageIndex !== null && stageIndex >= 0 && (
                <button
                  type="button"
                  onClick={() => handleWaiveReimage(stageIndex)}
                  disabled={waivingReimageStageIdx === stageIndex}
                  style={{
                    padding: '2px 8px',
                    background: '#64748b',
                    color: 'white',
                    border: 'none',
                    borderRadius: '4px',
                    fontSize: '10px',
                    fontWeight: 600,
                    cursor: waivingReimageStageIdx === stageIndex ? 'wait' : 'pointer',
                    opacity: waivingReimageStageIdx === stageIndex ? 0.7 : 1,
                    whiteSpace: 'nowrap'
                  }}
                >
                  {waivingReimageStageIdx === stageIndex ? '…' : 'No need'}
                </button>
              )}

              {isAssignedToMe && !isCompleted && (() => {
                const stepIndexValue = (isStage && stageIndex !== null) ? stageIndex : (step.stage_index ?? step.step_index ?? step.step_order ?? stepIdx);
                const stepId = service ? service.id : `stage-${stepIndexValue}`;
                const isRunning = (stepTimerRunning &&
                  stepTimerRunning.serviceId === stepId &&
                  stepTimerRunning.stepIndex === stepIndexValue) || 
                  (stepTiming?.started_at && !stepTiming?.completed_at) ||
                  (step.status === 'In Progress' || step.status === 'in_progress');
                const hasBackendAssignment = !!(step.assignment && step.assignment.id);
                const canStart = !!service || hasBackendAssignment || isStage;

                if (!canStart) return null;

                const isServiceStep = !isStage && !!service;
                const serviceWorkBlockedMsg = isServiceStep ? getServiceWorkBlockedMessage(currentJob) : null;
                const startBlockedMsg = jobWaitingBlockedMsg || serviceWorkBlockedMsg || postJobWorkBlockedMsg;
                const isWaitingBlocked = !!jobWaitingBlockedMsg;
                const startDisabled = !!startBlockedMsg && !isWaitingBlocked;
                const startLooksBlocked = !!startBlockedMsg;

                return !isRunning ? (
                  <button
                    onClick={() => {
                      if (isWaitingBlocked) {
                        showJobWaitingModal();
                        return;
                      }
                      if (!startDisabled) {
                        startStepTimer(step, service, isStage ? stageIndex : null);
                      }
                    }}
                    disabled={startDisabled}
                    title={startBlockedMsg || undefined}
                    style={{
                      padding: '2px 6px',
                      background: startLooksBlocked ? '#94a3b8' : '#3b82f6',
                      color: 'white',
                      border: 'none',
                      borderRadius: '4px',
                      fontSize: '10px',
                      fontWeight: 600,
                      cursor: startDisabled ? 'not-allowed' : 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '3px',
                      transition: 'all 0.2s'
                    }}
                    onMouseEnter={(e) => !startLooksBlocked && (e.currentTarget.style.background = '#2563eb')}
                    onMouseLeave={(e) => !startLooksBlocked && (e.currentTarget.style.background = '#3b82f6')}
                  >
                    <FiPlay size={10} /> Start
                  </button>
                ) : (
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                    {viewerTier >= 4 && viewerTier <= 5 && resolvedStageIndex >= 0 && currentJob?.status !== 'completed' && !showDelayForm && (
                      <button
                        type="button"
                        onClick={() => {
                          setDelayFormStageIndex(resolvedStageIndex);
                          setDelayReasonDraft('');
                        }}
                        style={{
                          padding: '2px 6px',
                          background: '#f59e0b',
                          color: 'white',
                          border: 'none',
                          borderRadius: '4px',
                          fontSize: '10px',
                          fontWeight: 600,
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '3px',
                          transition: 'all 0.2s'
                        }}
                        onMouseEnter={(e) => e.currentTarget.style.background = '#d97706'}
                        onMouseLeave={(e) => e.currentTarget.style.background = '#f59e0b'}
                      >
                        <FiClock size={10} /> Delayed
                      </button>
                    )}
                    <button
                      onClick={() => {
                        if (needsMandatoryImages) {
                          showError('Upload required', mandatoryImagesMessage);
                          return;
                        }
                        endStepTimer(step, service, isStage ? stageIndex : null);
                      }}
                      disabled={needsMandatoryImages}
                      title={needsMandatoryImages ? mandatoryImagesMessage : undefined}
                      style={{
                        padding: '2px 6px',
                        background: needsMandatoryImages ? '#94a3b8' : '#10b981',
                        color: 'white',
                        border: 'none',
                        borderRadius: '4px',
                        fontSize: '10px',
                        fontWeight: 600,
                        cursor: needsMandatoryImages ? 'not-allowed' : 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '3px',
                        transition: 'all 0.2s',
                        opacity: needsMandatoryImages ? 0.75 : 1,
                      }}
                      onMouseEnter={(e) => {
                        if (needsMandatoryImages) return;
                        e.currentTarget.style.background = '#059669';
                      }}
                      onMouseLeave={(e) => {
                        if (needsMandatoryImages) return;
                        e.currentTarget.style.background = '#10b981';
                      }}
                    >
                      <FiSquare size={10} /> End
                    </button>
                  </div>
                );
              })()}
            </div>
          </div>

          {stepTiming && (stepTiming.started_at || stepTiming.completed_at) && (
            <div style={{
              display: 'flex',
              flexDirection: 'column',
              gap: '4px',
              padding: '8px 10px',
              background: '#f8fafc',
              borderRadius: '6px',
              border: '1px solid #e2e8f0',
              fontSize: '10px'
            }}>
              {stepTiming.started_at && (
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: theme.textSecondary, fontWeight: 600 }}>Started:</span>
                  <span style={{ color: theme.textPrimary, fontWeight: 500 }}>{formatTime(stepTiming.started_at)}</span>
                </div>
              )}
              {stepTiming.completed_at && (
                <>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ color: theme.textSecondary, fontWeight: 600 }}>Completed:</span>
                    <span style={{ color: theme.textPrimary, fontWeight: 500 }}>{formatTime(stepTiming.completed_at)}</span>
                  </div>
                  {stepTiming.duration_minutes ? (
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ color: theme.textSecondary, fontWeight: 600 }}>Duration:</span>
                      <span style={{ color: theme.textPrimary, fontWeight: 500 }}>{formatDuration(stepTiming.duration_minutes)}</span>
                    </div>
                  ) : null}
                </>
              )}
            </div>
          )}
        </div>
      </div>
      {showDelayForm && (
        <div
          style={{
            padding: '10px 12px',
            marginLeft: '0',
            background: '#FFFBEB',
            border: '1px solid #f59e0b',
            borderRadius: '8px',
          }}
        >
          <div style={{ fontSize: '10px', fontWeight: 700, color: theme.textPrimary, marginBottom: '6px' }}>
            Delay reason (optional)
          </div>
          <textarea
            value={delayReasonDraft}
            onChange={(e) => setDelayReasonDraft(e.target.value)}
            rows={2}
            placeholder="Why is this step delayed?"
            disabled={delaySubmitting}
            style={{
              width: '100%',
              boxSizing: 'border-box',
              fontSize: '11px',
              padding: '8px',
              borderRadius: '6px',
              border: `1px solid ${theme.border}`,
              resize: 'vertical',
              minHeight: '48px',
            }}
          />
          <div style={{ display: 'flex', gap: '8px', marginTop: '8px', flexWrap: 'wrap' }}>
            <button
              type="button"
              disabled={delaySubmitting}
              onClick={() => updateStageStatus(resolvedStageIndex, 'Delayed', delayReasonDraft)}
              style={{
                padding: '6px 12px',
                background: '#f59e0b',
                color: 'white',
                border: 'none',
                borderRadius: '6px',
                fontSize: '10px',
                fontWeight: 600,
                cursor: delaySubmitting ? 'wait' : 'pointer',
                opacity: delaySubmitting ? 0.7 : 1,
              }}
            >
              {delaySubmitting ? 'Saving…' : 'Save delay'}
            </button>
            <button
              type="button"
              disabled={delaySubmitting}
              onClick={() => {
                setDelayFormStageIndex(null);
                setDelayReasonDraft('');
              }}
              style={{
                padding: '6px 12px',
                background: '#e2e8f0',
                color: theme.textPrimary,
                border: 'none',
                borderRadius: '6px',
                fontSize: '10px',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Cancel
            </button>
          </div>
        </div>
      )}
      {(savedDelayReason || stageRowDelayed) && !showDelayForm && resolvedStageIndex >= 0 && (
        <div style={{ fontSize: '10px', color: theme.error, fontWeight: 600, padding: '0 4px' }}>
          {savedDelayReason ? `Delay: ${savedDelayReason}` : 'Step marked delayed'}
        </div>
      )}
      {needsMandatoryImages && !isCompleted && (
        <div style={{ fontSize: '10px', color: theme.error, fontWeight: 600, padding: '0 4px 6px' }}>
          {mandatoryImagesMessage}
        </div>
      )}
      </div>
    );
  };

  return (
    <CrmSkeleton name="tier4-jobs" loading={loading} layout="tier4-jobs">
    <div style={{
      background: theme.background,
      minHeight: "100vh",
    }}>
      <div className={TIER1_PAGE_INNER} style={{ padding: "12px" }}>
        {/* Compact Header Section */}
        <div style={{
          background: theme.background,
          borderRadius: 8,
          padding: "12px 16px",
          marginBottom: 12,
          border: `1px solid ${theme.border}`,
        }}>
          <div className={TIER1_PAGE_HEADER} style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: "8px"
          }}>
            <div>
              <h1 className="crm-page-header__title">
                My Assigned Jobs
              </h1>
              <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <div style={{ display: "flex", alignItems: "center", gap: "4px", color: theme.textSecondary }}>
                  <FiMapPin size={12} />
                  <span style={{ fontSize: "11px", fontWeight: 500 }}>{userLocation}</span>
                </div>
                <div style={{ width: '3px', height: '3px', background: '#cbd5e1', borderRadius: '50%' }}></div>
                <p style={{ fontSize: "11px", color: theme.textSecondary, margin: 0 }}>
                  View and manage your assigned jobs
                </p>
              </div>
            </div>

            <div className={TIER1_PAGE_ACTIONS} style={{ display: "flex", gap: 8 }}>
              <button
                style={{
                  background: "#FFFFFF",
                  color: "#344054",
                  padding: "6px 12px",
                  borderRadius: 6,
                  border: "1px solid #D0D5DD",
                  fontWeight: 500,
                  display: "flex",
                  alignItems: "center",
                  gap: 4,
                  cursor: "pointer",
                  fontSize: 12,
                  transition: "all 0.2s ease"
                }}
                onClick={fetchMyData}
                onMouseEnter={(e) => e.currentTarget.style.background = "#F9FAFB"}
                onMouseLeave={(e) => e.currentTarget.style.background = "#FFFFFF"}
              >
                <FiRefreshCw size={12} /> Refresh
              </button>
            </div>
          </div>
        </div>

        {/* Tab Navigation — always visible; list metrics/search only on Assigned Jobs */}
        <div style={{
          display: "flex",
          gap: 0,
          marginBottom: 12,
          background: theme.background,
          borderRadius: "8px 8px 0 0",
          border: `1px solid ${theme.border}`,
          overflowX: 'auto',
          overflowY: 'hidden',
          WebkitOverflowScrolling: 'touch',
          scrollbarWidth: 'none',
          msOverflowStyle: 'none',
        }}>
          <button
            onClick={() => {
              setActiveTab('assigned-jobs');
              syncJobSelectionToUrl(null, 'assigned-jobs');
            }}
            style={{
              padding: "12px 24px",
              background: "none",
              border: "none",
              borderBottom: `3px solid ${activeTab === 'assigned-jobs' ? theme.primary : 'transparent'}`,
              color: activeTab === 'assigned-jobs' ? theme.primary : theme.textSecondary,
              fontWeight: 600,
              fontSize: 14,
              cursor: "pointer",
              transition: "all 0.2s",
              position: "relative",
              bottom: "-1px",
              whiteSpace: 'nowrap',
              flexShrink: 0,
            }}
          >
            Assigned Jobs
          </button>
          <button
            onClick={() => {
              if (!selectedJobId) return;
              setActiveTab('current-job');
              syncJobSelectionToUrl(selectedJobId, 'current-job');
            }}
            disabled={!selectedJobId}
            style={{
              padding: "12px 24px",
              background: "none",
              border: "none",
              borderBottom: `3px solid ${activeTab === 'current-job' ? theme.primary : 'transparent'}`,
              color: activeTab === 'current-job' ? theme.primary : (!selectedJobId ? '#cbd5e1' : theme.textSecondary),
              fontWeight: 600,
              fontSize: 14,
              cursor: selectedJobId ? "pointer" : "not-allowed",
              transition: "all 0.2s",
              position: "relative",
              bottom: "-1px",
              whiteSpace: 'nowrap',
              flexShrink: 0,
            }}
          >
            Current Job
          </button>
        </div>

        {activeTab === 'assigned-jobs' && (
          <>
        {/* Compact Stats Cards */}
        <div className={TIER1_STATS_GRID} style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
          gap: 8,
          marginBottom: 12
        }}>
          {[
            {
              label: "Assigned Jobs",
              value: totalAssigned,
              color: cardColors.assigned,
              icon: FiBriefcase,
              description: "Total assigned"
            },
            {
              label: "Completed",
              value: completed,
              color: cardColors.completed,
              icon: FiCheckCircle,
              description: "Jobs finished"
            },
            {
              label: "In Progress",
              value: inProgress,
              color: cardColors.inProgress,
              icon: FiClock,
              description: "Currently working"
            },
            {
              label: "Pending",
              value: pending,
              color: cardColors.pending,
              icon: FiClock,
              description: "Waiting to start"
            },
            {
              label: "Completion Rate",
              value: completionRateDisplay,
              color: cardColors.completionRate,
              icon: FiTarget,
              description: "Of assigned jobs"
            }
          ].map((stat, index) => (
            <div
              key={index}
              style={{
                background: theme.background,
                padding: "12px",
                borderRadius: 8,
                border: `1px solid ${theme.border}`,
                transition: "all 0.2s ease",
                cursor: "pointer",
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.transform = "translateY(-2px)";
                e.currentTarget.style.boxShadow = "0 4px 12px rgba(0,0,0,0.1)";
                e.currentTarget.style.borderColor = stat.color;
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.transform = "translateY(0)";
                e.currentTarget.style.boxShadow = "none";
                e.currentTarget.style.borderColor = theme.border;
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <div style={{
                  width: 32,
                  height: 32,
                  background: stat.color,
                  borderRadius: 6,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}>
                  <stat.icon size={14} color="white" />
                </div>

                <div>
                  <div style={{
                    fontSize: 16,
                    fontWeight: 800,
                    color: stat.color,
                    lineHeight: 1,
                    marginBottom: 2
                  }}>
                    {stat.value}
                  </div>
                  <div style={{
                    fontSize: 11,
                    color: theme.textSecondary,
                    fontWeight: 600,
                    marginBottom: 2
                  }}>
                    {stat.label}
                  </div>
                  <div style={{
                    fontSize: 10,
                    color: theme.textSecondary,
                    fontWeight: 500
                  }}>
                    {stat.description}
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Search and Filter Bar */}
        <div style={{
          background: theme.background,
          borderRadius: 8,
          padding: "12px 16px",
          marginBottom: 12,
          border: `1px solid ${theme.border}`,
        }}>
          <div className={`${CRM_FILTER_TOOLBAR_CLASS} ${CRM_FILTER_TOOLBAR_SINGLE_LINE}`} style={{ ...CRM_FILTER_TOOLBAR_ROW, gap: "8px" }}>
            {/* Search Input */}
            <div style={{
              ...CRM_FILTER_TOOLBAR_SEARCH_WRAP,
              minWidth: 0,
            }} className={TIER1_SEARCH_FIELD}>
              <FiSearch
                style={{
                  position: "absolute",
                  left: 12,
                  top: "50%",
                  transform: "translateY(-50%)",
                  color: theme.textSecondary,
                  fontSize: 14,
                  zIndex: 2
                }}
              />
              <input
                placeholder="Search jobs by code, customer, vehicle, or bay..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                style={{
                  width: "100%",
                  padding: "8px 8px 8px 32px",
                  borderRadius: 6,
                  border: `1px solid ${theme.border}`,
                  background: theme.background,
                  fontSize: 12,
                  fontWeight: 500,
                  transition: "all 0.2s ease",
                  outline: "none"
                }}
                onFocus={(e) => e.currentTarget.style.borderColor = theme.primary}
                onBlur={(e) => e.currentTarget.style.borderColor = theme.border}
              />
            </div>

            <div className="crm-filter-date-row" style={{ ...CRM_FILTER_DATE_ROW, gap: 8 }}>
              <span style={{ fontSize: 11, color: theme.textSecondary, fontWeight: 600, whiteSpace: "nowrap", flexShrink: 0 }}>Created</span>
              <div style={{ position: "relative", flexShrink: 0, minWidth: "120px" }}>
                <input
                  type="date"
                  value={filterJobDateFrom}
                  onChange={(e) => setFilterJobDateFrom(e.target.value)}
                  title="From"
                  style={{
                    ...crmFilterDateInputStyle({
                    padding: "8px 8px 8px 28px",
                    borderRadius: 6,
                    border: `1px solid ${theme.border}`,
                    background: theme.background,
                    fontSize: 12,
                    fontWeight: 500,
                    color: filterJobDateFrom ? theme.textPrimary : theme.textSecondary,
                    outline: "none",
                    width: "100%",
                    }),
                  }}
                />
                <FiCalendar
                  size={14}
                  style={{
                    position: "absolute",
                    left: 8,
                    top: "50%",
                    transform: "translateY(-50%)",
                    color: filterJobDateFrom ? theme.primary : theme.textSecondary,
                    pointerEvents: "none",
                  }}
                />
              </div>
              <div style={{ position: "relative", flexShrink: 0, minWidth: "120px" }}>
                <input
                  type="date"
                  value={filterJobDateTo}
                  onChange={(e) => setFilterJobDateTo(e.target.value)}
                  title="To"
                  style={{
                    ...crmFilterDateInputStyle({
                    padding: "8px 8px 8px 28px",
                    borderRadius: 6,
                    border: `1px solid ${theme.border}`,
                    background: theme.background,
                    fontSize: 12,
                    fontWeight: 500,
                    color: filterJobDateTo ? theme.textPrimary : theme.textSecondary,
                    outline: "none",
                    width: "100%",
                    }),
                  }}
                />
                <FiCalendar
                  size={14}
                  style={{
                    position: "absolute",
                    left: 8,
                    top: "50%",
                    transform: "translateY(-50%)",
                    color: filterJobDateTo ? theme.primary : theme.textSecondary,
                    pointerEvents: "none",
                  }}
                />
              </div>
            </div>

            {/* Status Filter */}
            <div style={{ position: "relative", flexShrink: 0, minWidth: "140px" }}>
              <select
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                style={{
                  padding: "8px 32px 8px 28px",
                  borderRadius: 6,
                  border: `1px solid ${theme.border}`,
                  background: theme.background,
                  fontSize: 12,
                  fontWeight: 500,
                  color: filter !== 'all' ? theme.textPrimary : theme.textSecondary,
                  cursor: "pointer",
                  outline: "none",
                  appearance: "none",
                  width: "100%",
                  transition: "all 0.2s ease"
                }}
                onFocus={(e) => { e.currentTarget.style.borderColor = theme.primary; }}
                onBlur={(e) => { e.currentTarget.style.borderColor = theme.border; }}
              >
                <option value="all">All ({assignedJobs.length})</option>
                <option value="not_started">Not Started ({assignedJobs.filter(j => {
                  const s = j.status?.toLowerCase()?.replace(/\s+/g, '_');
                  return s === 'not_started' || s === 'pending' || !s;
                }).length})</option>
                <option value="waiting">Waiting ({assignedJobs.filter(j => j.status?.toLowerCase()?.replace(/\s+/g, '_') === 'waiting').length})</option>
                <option value="in_progress">In Progress ({inProgress})</option>
                <option value="completed">Completed ({completed})</option>
              </select>
              <FiFilter
                style={{
                  position: "absolute",
                  left: 8,
                  top: "50%",
                  transform: "translateY(-50%)",
                  color: filter !== 'all' ? theme.primary : theme.textSecondary,
                  fontSize: 14,
                  pointerEvents: "none"
                }}
              />
              <FiChevronDown
                style={{
                  position: "absolute",
                  right: 8,
                  top: "50%",
                  transform: "translateY(-50%)",
                  color: theme.textSecondary,
                  fontSize: 12,
                  pointerEvents: "none"
                }}
              />
            </div>

            {(filter !== 'all' || search || filterJobDateFrom || filterJobDateTo) && (
              <button
                onClick={() => { setFilter('all'); setSearch(''); setFilterJobDateFrom(''); setFilterJobDateTo(''); }}
                style={{
                  padding: "6px 12px",
                  borderRadius: 6,
                  border: `1px solid ${theme.border}`,
                  background: theme.background,
                  color: theme.textSecondary,
                  fontSize: 12,
                  fontWeight: 500,
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  gap: 4,
                  flexShrink: 0,
                  transition: "all 0.2s ease"
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.background = "#F9FAFB";
                  e.currentTarget.style.borderColor = theme.error;
                  e.currentTarget.style.color = theme.error;
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.background = theme.background;
                  e.currentTarget.style.borderColor = theme.border;
                  e.currentTarget.style.color = theme.textSecondary;
                }}
              >
                <FiX size={14} /> Clear
              </button>
            )}
          </div>
        </div>
          </>
        )}

        {/* Assigned Jobs Tab */}
        {activeTab === 'assigned-jobs' && (
          <div style={{
            background: theme.background,
            borderRadius: 8,
            padding: "16px",
            border: `1px solid ${theme.border}`,
            minHeight: "400px"
          }}>
            {filteredJobs.length === 0 ? (
              <div style={{
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                padding: "32px 16px",
                color: "#9ca3af",
                textAlign: "center"
              }}>
                <FiAlertCircle size={48} />
                <h3 style={{ margin: "16px 0 8px 0", color: theme.textPrimary, fontSize: 16, fontWeight: 600 }}>
                  No Jobs Found
                </h3>
                <p style={{ margin: 0, fontSize: 12, color: theme.textSecondary }}>
                  {search || filter !== 'all' ? 'Try changing your search or filters' : 'You don\'t have any jobs assigned'}
                </p>
              </div>
            ) : (
              <div style={{ ...staffTableSurface, overflow: "hidden" }}>
                <div className={TIER1_TABLE_SCROLL} style={{ ...staffTableScrollWrap, position: "relative" }}>
                  <table style={{ ...staffTableLayout, fontSize: "11px", minWidth: "600px" }}>
                    <thead>
                      <tr>
                        <th style={staffStickyTh({ width: "15%", minWidth: "80px" })}>Job</th>
                        <th style={staffStickyTh({ width: "18%", minWidth: "100px" })}>Customer</th>
                        <th style={staffStickyTh({ width: "20%", minWidth: "110px" })}>Vehicle</th>
                        <th style={staffStickyTh({ width: "10%", minWidth: "70px" })}>Bay</th>
                        <th style={staffStickyTh({ width: "12%", minWidth: "80px" })}>
                          <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                            <FiCalendar size={12} style={{ opacity: 0.85 }} aria-hidden />
                            Created
                          </span>
                        </th>
                        <th style={staffStickyTh({ width: "11%", minWidth: "75px" })}>Status</th>
                        <th style={staffStickyTh({ width: "14%", minWidth: "85px" })}>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredJobs.map((job) => {
                        const jobLabel = job.job_code || job.human_code || `Job #${job.id}`;
                        const customerName = job.customers?.name || job.customer_name || "N/A";
                        const vehicleLine = job.vehicle || "N/A";
                        const bayName = job.bays?.name || job.bay || "Not assigned";
                        const st = job.status || "pending";
                        const stColor = getAssignedJobStatusColor(st);
                        const createdParts = formatJobDateTimeParts(getJobTimestamp(job));
                        return (
                          <tr
                            key={job.id || job.job_id}
                            style={{
                              background: selectedJobId === job.id ? "#FFF7ED" : theme.background,
                              borderBottom: `1px solid ${theme.border}`,
                            }}
                          >
                            <td style={{ ...staffTdFixed() }}>
                              <span
                                style={{
                                  background: theme.primary,
                                  color: "white",
                                  padding: "3px 6px",
                                  borderRadius: "4px",
                                  fontWeight: 600,
                                  fontSize: "10px",
                                  display: "inline-block",
                                  maxWidth: "100%",
                                  overflow: "hidden",
                                  textOverflow: "ellipsis",
                                  whiteSpace: "nowrap",
                                  verticalAlign: "middle",
                                }}
                                title={jobLabel}
                              >
                                {jobLabel}
                              </span>
                            </td>
                            <td style={{ ...staffTdFixed(), color: theme.textPrimary }} title={customerName}>
                              {customerName}
                            </td>
                            <td style={{ ...staffTdFixed(), color: theme.textPrimary }} title={vehicleLine}>
                              {vehicleLine}
                            </td>
                            <td
                              style={{ ...staffTdFixed(), color: bayName !== "Not assigned" ? theme.textPrimary : theme.textSecondary }}
                              title={bayName}
                            >
                              {bayName}
                            </td>
                            <td style={{ ...staffTdFixed(), verticalAlign: "top" }} title={createdParts?.fullTitle}>
                              {createdParts ? (
                                <div
                                  style={{
                                    display: "flex",
                                    flexDirection: "column",
                                    gap: 2,
                                    lineHeight: 1.25,
                                    padding: "4px 6px",
                                    borderRadius: 6,
                                    background: "#F9FAFB",
                                    border: `1px solid ${theme.border}`,
                                    maxWidth: "100%",
                                  }}
                                >
                                  <span style={{ fontWeight: 700, fontSize: "9px", color: theme.textPrimary }}>
                                    {createdParts.dateLine}
                                  </span>
                                  <span
                                    style={{
                                      fontSize: "9px",
                                      color: theme.textSecondary,
                                      fontVariantNumeric: "tabular-nums",
                                      fontWeight: 600,
                                    }}
                                  >
                                    {createdParts.timeLine}
                                  </span>
                                </div>
                              ) : (
                                <span style={{ color: theme.textSecondary, fontSize: "10px" }}>—</span>
                              )}
                            </td>
                            <td style={staffTdFixed()}>
                              <span
                                title={String(st).replace(/_/g, " ")}
                                style={{
                                  padding: "3px 6px",
                                  borderRadius: "4px",
                                  fontSize: "10px",
                                  fontWeight: 600,
                                  display: "inline-block",
                                  maxWidth: "100%",
                                  overflow: "hidden",
                                  textOverflow: "ellipsis",
                                  whiteSpace: "nowrap",
                                  background: `${stColor}15`,
                                  color: stColor,
                                  border: `1px solid ${stColor}40`,
                                }}
                              >
                                {formatAssignedStatusLabel(st)}
                              </span>
                            </td>
                            <td style={{ ...staffTdFixed(), overflow: "visible" }}>
                              {canViewerStartJobFromList(job, currentStaffId) ? (
                                startingJobId === job.id ? (
                                  <button
                                    disabled
                                    style={{
                                      padding: "5px 10px",
                                      background: theme.primary,
                                      color: "white",
                                      border: "none",
                                      borderRadius: 6,
                                      fontSize: "11px",
                                      fontWeight: 600,
                                      cursor: "not-allowed",
                                      opacity: 0.9,
                                      display: "flex",
                                      alignItems: "center",
                                      gap: "4px",
                                    }}
                                  >
                                    <span
                                      style={{
                                        width: 12,
                                        height: 12,
                                        border: "2px solid rgba(255,255,255,0.3)",
                                        borderTopColor: "white",
                                        borderRadius: "50%",
                                        animation: "spin 0.8s linear infinite",
                                        flexShrink: 0,
                                      }}
                                    />
                                    …
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => startJob(job.id)}
                                    disabled={!!startingJobId}
                                    style={{
                                      padding: "5px 10px",
                                      background: theme.primary,
                                      color: "white",
                                      border: "none",
                                      borderRadius: 6,
                                      fontSize: "11px",
                                      fontWeight: 600,
                                      cursor: startingJobId ? "not-allowed" : "pointer",
                                      opacity: startingJobId ? 0.7 : 1,
                                      display: "flex",
                                      alignItems: "center",
                                      gap: "4px",
                                    }}
                                    onMouseEnter={(e) => !startingJobId && (e.currentTarget.style.background = theme.buttonHover)}
                                    onMouseLeave={(e) => (e.currentTarget.style.background = theme.primary)}
                                  >
                                    <FiPlay size={12} /> Start
                                  </button>
                                )
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => handleJobSelect(job.id)}
                                  style={{
                                    padding: "5px 10px",
                                    background: "#f0f9ff",
                                    color: theme.primary,
                                    border: `1px solid ${theme.primary}`,
                                    borderRadius: 6,
                                    fontSize: "11px",
                                    fontWeight: 600,
                                    cursor: "pointer",
                                    display: "flex",
                                    alignItems: "center",
                                    gap: "4px",
                                  }}
                                  onMouseEnter={(e) => {
                                    e.currentTarget.style.background = theme.primary;
                                    e.currentTarget.style.color = "white";
                                  }}
                                  onMouseLeave={(e) => {
                                    e.currentTarget.style.background = "#f0f9ff";
                                    e.currentTarget.style.color = theme.primary;
                                  }}
                                >
                                  <FiArrowRight size={12} /> View
                                </button>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Current Job Tab */}
        {activeTab === 'current-job' && (
          <div className={CRM_MYJOBS_CURRENT_PANEL} style={{
            background: theme.background,
            borderRadius: 8,
            padding: 0,
            border: `1px solid ${theme.border}`,
          }}>
            {jobDetailsLoading ? (
              <CrmSkeleton name="tier4-jobs-details" loading layout="tier4-jobs-details">
                <div style={{ minHeight: 400, width: "100%" }} />
              </CrmSkeleton>
            ) : !currentJob ? (
              <div style={{
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                padding: "48px 24px",
                textAlign: "center",
                color: theme.textSecondary
              }}>
                <FiAlertCircle size={48} />
                <h3 style={{ margin: "16px 0 8px 0", color: theme.textPrimary, fontSize: 16, fontWeight: 600 }}>
                  No Job Selected
                </h3>
                <p style={{ margin: 0, fontSize: 12 }}>
                  Please select a job from the Assigned Jobs tab
                </p>
              </div>
            ) : (
              <div className={`${CRM_DETAIL_SPLIT} ${CRM_MYJOBS_CURRENT_PANEL}`} style={{
                gap: "16px",
                padding: "16px",
              }}>
                {/* Left Column - Timeline */}
                <div className={CRM_DETAIL_SPLIT_LEFT} style={{
                  minHeight: 0,
                }}>
                  <div className={CRM_MYJOBS_TIMELINE_PANEL} style={{
                    flex: 1,
                    display: "flex",
                    flexDirection: "column",
                    minHeight: 0,
                    background: "#f8fafc",
                    border: `1px solid ${theme.border}`,
                    borderRadius: 10,
                    overflowX: "clip",
                    boxShadow: "0 1px 3px rgba(0,0,0,0.06)"
                  }}>
                  <div className={CRM_MYJOBS_TIMELINE_HEADER} style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    flexWrap: "wrap",
                    gap: 10,
                    padding: "14px 16px",
                    background: "#ffffff",
                    borderBottom: `1px solid ${theme.border}`
                  }}>
                    <h3 style={{
                      margin: 0,
                      fontSize: 15,
                      color: theme.textPrimary,
                      fontWeight: 700
                    }}>
                      Service Steps Timeline
                    </h3>
                    <div className={CRM_MYJOBS_TIMELINE_HEADER_BADGES} style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
                      <CreationTimer job={currentJob} variant="default" />
                      <LiveTimer 
                        startTime={getJobStartTime(currentJob)} 
                        status={currentJob?.status}
                        bufferMinutes={liveBufferMinutes}
                        variant="default"
                        showIdle={currentJob?.status !== 'completed'}
                      />
                    </div>
                  </div>

                  <div
                    className={`scrollbar-custom ${CRM_MYJOBS_TIMELINE_SCROLL}`}
                    style={{
                      flex: 1,
                      display: "flex",
                      flexDirection: "column",
                      gap: "14px",
                      minHeight: 0,
                      padding: "14px 12px 16px 14px"
                    }}
                  >
                    {/* Pre-Job Steps */}
                    {currentJob.pre_job_steps && currentJob.pre_job_steps.length > 0 && (
                      <div className={CRM_JOB_PHASE_BLOCK} style={{
                        padding: "14px",
                        background: "#ffffff",
                        borderRadius: 8,
                        border: "1px solid #e2e8f0",
                        borderLeft: "4px solid #3b82f6"
                      }}>
                        <div style={{
                          display: "flex",
                          alignItems: "center",
                          gap: "8px",
                          paddingBottom: "10px",
                          marginBottom: "10px",
                          borderBottom: "1px solid #e2e8f0"
                        }}>
                          <h4 style={{ margin: 0, fontSize: 13, color: "#1e40af", fontWeight: 700 }}>
                            Pre-Job Steps
                          </h4>
                        </div>
                        <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                          {currentJob.pre_job_steps.map((step, stepIdx) => {
                            const stageIndex = currentJob.stages?.findIndex(
                              (s) => s && String(s.name || '').trim() === String(step.name || '').trim()
                            ) ?? -1;
                            return renderStepItem(step, stepIdx, null, true, stageIndex >= 0 ? stageIndex : null);
                          })}
                        </div>
                      </div>
                    )}

                    {/* Service Steps */}
                    {currentJob.services_by_category && currentJob.category_order && currentJob.category_order.length > 0 ? (
                      currentJob.category_order.map((category) => {
                        const categoryServices = currentJob.services_by_category[category] || [];
                        return categoryServices.length > 0 && (
                          <div key={category} className={CRM_JOB_PHASE_BLOCK} style={{
                            padding: "14px",
                            background: "#ffffff",
                            borderRadius: 8,
                            border: "1px solid #e2e8f0",
                            borderLeft: "4px solid #3b82f6"
                          }}>
                            <div style={{
                              display: "flex",
                              alignItems: "center",
                              gap: "8px",
                              paddingBottom: "10px",
                              marginBottom: "10px",
                              borderBottom: "1px solid #e2e8f0"
                            }}>
                              <h4 style={{ margin: 0, fontSize: 13, color: "#1e40af", fontWeight: 700 }}>
                                {category}
                              </h4>
                            </div>

                            {categoryServices.map((service, serviceIdx) => (
                              <div key={`${service.id}-${serviceIdx}`} style={{ marginBottom: "12px" }}>
                                <div className={CRM_JOB_SERVICE_HEADER} style={{
                                  display: "flex",
                                  justifyContent: "space-between",
                                  alignItems: "center",
                                  flexWrap: "wrap",
                                  gap: 8,
                                  paddingBottom: "6px",
                                  marginBottom: "6px",
                                  borderBottom: "1px solid #e2e8f0"
                                }}>
                                  <div style={{ fontSize: 12, color: theme.textPrimary, fontWeight: 600 }}>
                                    {service.name}
                                  </div>
                                  <div className={CRM_JOB_SERVICE_HEADER_ACTIONS} style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginLeft: "auto" }}>
                                    {renderServiceBulkControls(service, `${category}-${serviceIdx}-${String(service.id ?? '')}`)}
                                    <span style={{
                                      background: "#dbeafe",
                                      color: "#1e40af",
                                      padding: "2px 8px",
                                      borderRadius: 10,
                                      fontSize: 10,
                                      fontWeight: 600
                                    }}>
                                      {service.steps?.length || 0} steps
                                    </span>
                                  </div>
                                </div>

                                <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                                  {service.steps && service.steps.map((step, stepIdx) =>
                                    renderStepItem(step, stepIdx, service, false, null)
                                  )}
                                </div>
                              </div>
                            ))}
                          </div>
                        );
                      })
                    ) : currentJob.services && currentJob.services.length > 0 ? (
                      currentJob.services.map((service, serviceIdx) => (
                        <div key={`${service.id}-${serviceIdx}`} className={CRM_JOB_PHASE_BLOCK} style={{
                          padding: "14px",
                          background: "#ffffff",
                          borderRadius: 8,
                          border: "1px solid #e2e8f0",
                          borderLeft: "4px solid #3b82f6"
                        }}>
                          <div className={CRM_JOB_SERVICE_HEADER} style={{
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                            flexWrap: "wrap",
                            gap: 8,
                            paddingBottom: "10px",
                            marginBottom: "10px",
                            borderBottom: "1px solid #e2e8f0"
                          }}>
                            <div style={{ fontSize: 12, color: theme.textPrimary, fontWeight: 600 }}>
                              {service.name}
                            </div>
                            <div className={CRM_JOB_SERVICE_HEADER_ACTIONS} style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginLeft: "auto" }}>
                              {renderServiceBulkControls(service, `flat-${serviceIdx}-${String(service.id ?? '')}`)}
                              <span style={{
                                background: "#dbeafe",
                                color: "#1e40af",
                                padding: "2px 8px",
                                borderRadius: 10,
                                fontSize: 10,
                                fontWeight: 600
                              }}>
                                {service.steps?.length || 0} steps
                              </span>
                            </div>
                          </div>

                          <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                            {service.steps && service.steps.map((step, stepIdx) =>
                              renderStepItem(step, stepIdx, service, false, null)
                            )}
                          </div>
                        </div>
                      ))
                    ) : (
                      <div style={{
                        color: theme.textSecondary,
                        textAlign: "center",
                        padding: "24px 16px",
                        fontSize: 13,
                        background: "#ffffff",
                        borderRadius: 8,
                        border: `1px dashed ${theme.border}`
                      }}>
                        No services assigned to this job
                      </div>
                    )}

                    {/* Recheck Steps */}
                    {currentJob.recheck_steps && currentJob.recheck_steps.length > 0 && (
                      <div style={{
                        padding: "14px",
                        background: "#ffffff",
                        borderRadius: 8,
                        border: "1px solid #e2e8f0",
                        borderLeft: "4px solid #f59e0b"
                      }}>
                        <div style={{
                          display: "flex",
                          alignItems: "center",
                          gap: "8px",
                          paddingBottom: "10px",
                          marginBottom: "10px",
                          borderBottom: "1px solid #e2e8f0"
                        }}>
                          <h4 style={{ margin: 0, fontSize: 13, color: "#b45309", fontWeight: 700 }}>
                            Recheck Steps
                          </h4>
                        </div>
                        <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                          {currentJob.recheck_steps.map((step, idx) => {
                            const stageIndex = currentJob.stages?.findIndex(
                              (s) => s && String(s.name || '').trim() === String(step.name || '').trim()
                            ) ?? -1;
                            return renderStepItem(step, idx, null, true, stageIndex >= 0 ? stageIndex : null);
                          })}
                        </div>
                      </div>
                    )}

                    {/* Reimage Steps */}
                    {currentJob.reimage_steps && currentJob.reimage_steps.length > 0 && (
                      <div style={{
                        padding: "14px",
                        background: "#ffffff",
                        borderRadius: 8,
                        border: "1px solid #e2e8f0",
                        borderLeft: "4px solid #10b981"
                      }}>
                        <div style={{
                          display: "flex",
                          alignItems: "center",
                          gap: "8px",
                          paddingBottom: "10px",
                          marginBottom: "10px",
                          borderBottom: "1px solid #e2e8f0"
                        }}>
                          <h4 style={{ margin: 0, fontSize: 13, color: "#047857", fontWeight: 700 }}>
                            Re-Image Steps
                          </h4>
                        </div>
                        <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                          {currentJob.reimage_steps.map((step, idx) => {
                            const stageIndex = currentJob.stages?.findIndex(
                              (s) => s && String(s.name || '').trim() === String(step.name || '').trim()
                            ) ?? -1;
                            return renderStepItem(step, idx, null, true, stageIndex >= 0 ? stageIndex : null);
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                  </div>
                </div>

                {/* Right Column - Job Info */}
                <div style={{
                  padding: "16px",
                  display: "flex",
                  flexDirection: "column",
                  gap: "12px"
                }}>
                  {(() => {
                    const delayBannerActive =
                      currentJob.delayed === true ||
                      String(currentJob.status || '').toLowerCase() === 'delayed' ||
                      (Array.isArray(currentJob.stages) &&
                        currentJob.stages.some((s) => s && String(s.status) === 'Delayed'));
                    const hasDelayLog =
                      Array.isArray(currentJob.delays) && currentJob.delays.length > 0;
                    if (!delayBannerActive && !hasDelayLog) return null;
                    return (
                    <div
                      style={{
                        padding: "12px 14px",
                        borderRadius: 8,
                        border: `1px solid ${theme.error}`,
                        background: "#FEF2F2",
                        color: "#991B1B",
                        fontSize: 12,
                        fontWeight: 600,
                        display: "flex",
                        alignItems: "flex-start",
                        gap: 8,
                      }}
                    >
                      <FiAlertCircle size={18} style={{ flexShrink: 0, marginTop: 1 }} />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontWeight: 700, marginBottom: 4 }}>
                          {delayBannerActive ? "Delayed" : "Delay history"}
                        </div>
                        {delayBannerActive && (
                          <div style={{ fontWeight: 500, opacity: 0.95, marginBottom: 10 }}>
                            This job has at least one step marked delayed. Managers (Tier 2), supervisors (Tier 3–4), and front desk have been notified.
                            {Number(currentJob.delay_time) > 0
                              ? ` Total delay recorded: ${currentJob.delay_time} min.`
                              : ''}
                          </div>
                        )}
                        {hasDelayLog && (
                          <div style={{ fontWeight: 500 }}>
                            <div style={{ fontWeight: 700, marginBottom: 6, fontSize: 11, textTransform: "uppercase", letterSpacing: "0.02em" }}>
                              Delay messages
                            </div>
                            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                              {sortDelaysNewestFirst(currentJob.delays).map((d, i) => {
                                const msg = getDelayEntryMessage(d);
                                const by = formatDelayReporterLabel(d.staff_id, []);
                                const when = d.at
                                  ? new Date(d.at).toLocaleString(undefined, {
                                      dateStyle: "short",
                                      timeStyle: "short",
                                    })
                                  : "";
                                return (
                                  <div
                                    key={`${d.at || "d"}-${i}`}
                                    style={{
                                      padding: "8px 10px",
                                      background: "#fff",
                                      borderRadius: 6,
                                      border: "1px solid #FECACA",
                                      color: "#7f1d1d",
                                    }}
                                  >
                                    <div style={{ fontWeight: 600, marginBottom: 4 }}>{msg}</div>
                                    <div style={{ fontSize: 11, fontWeight: 500, opacity: 0.9 }}>
                                      Delayed by: {by}
                                      {when ? ` · ${when}` : ""}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                    );
                  })()}
                  {/* Vehicle Info + Requested Delivery */}
                  <div className={TIER1_TWO_COL_GRID} style={{
                    gap: "12px"
                  }}>
                    <div style={{
                      background: "#f8fafc",
                      border: `1px solid ${theme.border}`,
                      borderRadius: 6,
                      padding: "12px",
                      borderTop: "3px solid #10b981"
                    }}>
                      <h4 style={{
                        margin: "0 0 8px 0",
                        fontSize: 12,
                        color: theme.textPrimary,
                        fontWeight: 700
                      }}>
                        Vehicle Information
                      </h4>
                      {currentJob.vehicles ? (
                        <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                          <div style={{ fontSize: 11, color: theme.textPrimary, fontWeight: 500 }}>
                            {currentJob.vehicles.plate_number || currentJob.vehicles.registration_number || 'N/A'}
                          </div>
                          <div style={{ fontSize: 11, color: theme.textPrimary, fontWeight: 500 }}>
                            {currentJob.vehicles.make || 'N/A'}
                          </div>
                          <div style={{ fontSize: 11, color: theme.textPrimary, fontWeight: 500 }}>
                            {currentJob.vehicles.model || 'N/A'}
                          </div>
                          <div style={{ fontSize: 11, color: theme.textPrimary, fontWeight: 500 }}>
                            {currentJob.vehicles.year || 'N/A'}
                          </div>
                        </div>
                      ) : (
                        <div style={{ fontSize: 11, color: "#94a3b8", padding: "4px 0" }}>
                          No information
                        </div>
                      )}
                    </div>

                    {hasRequestedDelivery(currentJob) && (
                      <div style={{
                        background: "#f8fafc",
                        border: `1px solid ${theme.border}`,
                        borderRadius: 6,
                        padding: "12px",
                        borderTop: "3px solid #0ea5e9"
                      }}>
                        <h4 style={{
                          margin: "0 0 8px 0",
                          fontSize: 12,
                          color: theme.textPrimary,
                          fontWeight: 700
                        }}>
                          Requested delivery
                        </h4>
                        <JobRequestedDeliverySection
                          mode="read"
                          values={currentJob}
                          showTitle={false}
                        />
                      </div>
                    )}
                  </div>

                  {hasVisibleJobOptionalFields(currentJob, 4) && (
                    <div style={{
                      background: "#f8fafc",
                      border: `1px solid ${theme.border}`,
                      borderRadius: 6,
                      padding: "12px",
                      marginTop: "12px",
                      borderTop: "3px solid #8b5cf6"
                    }}>
                      <h4 style={{
                        margin: "0 0 8px 0",
                        fontSize: 12,
                        color: theme.textPrimary,
                        fontWeight: 700
                      }}>
                        Job notes
                      </h4>
                      <JobOptionalFieldsSection
                        mode="read"
                        values={currentJob}
                        viewerTier={4}
                        showTitle={false}
                      />
                    </div>
                  )}

                  {/* Job Summary */}
                  <div style={{
                    background: "#f8fafc",
                    border: `1px solid ${theme.border}`,
                    borderRadius: 6,
                    padding: "12px",
                    borderTop: "3px solid #f59e0b",
                    marginTop: "12px"
                  }}>
                    <h4 style={{
                      margin: "0 0 8px 0",
                      fontSize: 12,
                      color: theme.textPrimary,
                      fontWeight: 700
                    }}>
                      Job Summary
                    </h4>
                    {jobSummary ? (
                      <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11 }}>
                          <span style={{ color: theme.textSecondary, fontWeight: 600 }}>Total Steps:</span>
                          <span style={{ color: theme.textPrimary, fontWeight: 500 }}>{jobSummary.total_steps}</span>
                        </div>
                        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11 }}>
                          <span style={{ color: theme.textSecondary, fontWeight: 600 }}>Completed:</span>
                          <span style={{ color: "#10b981", fontWeight: 600 }}>{jobSummary.completed_steps}</span>
                        </div>
                        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11 }}>
                          <span style={{ color: theme.textSecondary, fontWeight: 600 }}>Pending:</span>
                          <span style={{ color: "#f59e0b", fontWeight: 600 }}>{jobSummary.pending_steps}</span>
                        </div>
                        <div style={{ height: "1px", background: "#e2e8f0", margin: "4px 0" }}></div>
                        {(jobSummary.creation_to_start_minutes != null ||
                          getCreationToStartMinutes(currentJob) != null) && (
                          <div style={{
                            display: "flex",
                            justifyContent: "space-between",
                            fontSize: 11,
                            padding: "6px",
                            background: "#e0f2fe",
                            borderRadius: 4,
                            border: "1px solid #bae6fd"
                          }}>
                            <span style={{ color: theme.textSecondary, fontWeight: 600 }}>Creation to start:</span>
                            <span style={{ color: "#0369a1", fontWeight: 600 }}>
                              {formatCreationTimerMinutes(
                                jobSummary.creation_to_start_minutes ??
                                  getCreationToStartMinutes(currentJob)
                              )}
                            </span>
                          </div>
                        )}
                        <div style={{
                          display: "flex",
                          justifyContent: "space-between",
                          fontSize: 11,
                          padding: "6px",
                          background: "#f0fdf4",
                          borderRadius: 4
                        }}>
                          <span style={{ color: theme.textSecondary, fontWeight: 600 }}>Job time (excl. buffer):</span>
                          <span style={{ color: theme.textPrimary, fontWeight: 600 }}>
                            {formatDuration(liveElapsedMinutes || jobSummary.total_duration_minutes)}
                          </span>
                        </div>
                        {(liveBufferMinutes > 0 || (jobSummary.buffer_time_minutes != null && jobSummary.buffer_time_minutes > 0)) && (
                          <div style={{
                            display: "flex",
                            justifyContent: "space-between",
                            fontSize: 11,
                            padding: "6px",
                            background: "#fffbeb",
                            borderRadius: 4,
                            border: "1px solid #fde68a"
                          }}>
                            <span style={{ color: theme.textSecondary, fontWeight: 600 }}>Buffer (idle between steps):</span>
                            <span style={{ color: "#b45309", fontWeight: 600 }}>
                              {formatDuration(liveBufferMinutes || jobSummary.buffer_time_minutes || 0)}
                            </span>
                          </div>
                        )}
                      </div>
                    ) : (
                      <CrmSkeleton name="tier4-jobs-job-summary" loading layout="tier4-jobs-job-summary">
                        <div style={{ minHeight: 92, width: "100%" }} />
                      </CrmSkeleton>
                    )}
                  </div>

                  {currentJob?.customer_id ? (
                    <JobLinkedOffersSection
                      job={{ id: currentJob.id, customer_id: currentJob.customer_id }}
                      compact
                      theme={{
                        border: theme.border,
                        surface: theme.background,
                        textPrimary: theme.textPrimary,
                        textSecondary: theme.textSecondary,
                        primary: theme.primary,
                        mutedBg: "#f8fafc",
                      }}
                    />
                  ) : null}

                  {/* Complete Job Button */}
                  {currentJob && currentJob.status !== 'completed' && (
                    <div style={{
                      display: "flex",
                      flexDirection: "column",
                      alignItems: "center",
                      gap: 8,
                      marginTop: "8px"
                    }}>
                      <button
                        type="button"
                        onClick={handleCompleteJob}
                        disabled={jobDetailsLoading || !allTimelineStepsComplete}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: "8px",
                          padding: "10px 18px",
                          background: (jobDetailsLoading || !allTimelineStepsComplete) ? "#94a3b8" : "#10B981",
                          color: "white",
                          border: "none",
                          borderRadius: 8,
                          fontWeight: 600,
                          fontSize: 12,
                          cursor: (jobDetailsLoading || !allTimelineStepsComplete) ? "not-allowed" : "pointer",
                          transition: "all 0.2s",
                          opacity: 1
                        }}
                        onMouseEnter={(e) => {
                          if (jobDetailsLoading || !allTimelineStepsComplete) return;
                          e.currentTarget.style.background = "#059669";
                        }}
                        onMouseLeave={(e) => {
                          if (jobDetailsLoading || !allTimelineStepsComplete) return;
                          e.currentTarget.style.background = "#10B981";
                        }}
                      >
                        <FiCheckCircle size={14} /> Complete Job
                      </button>
                      {!allTimelineStepsComplete && jobSummary && jobSummary.total_steps > 0 && (
                        <p style={{ margin: 0, fontSize: 11, color: theme.textSecondary, textAlign: "center", maxWidth: 280 }}>
                          Finish all {jobSummary.total_steps} timeline steps ({jobSummary.completed_steps} done) to enable completion.
                        </p>
                      )}
                    </div>
                  )}

                  {/* Job Media Upload Section */}
                  {currentJob && (
                    <div style={{ marginTop: "16px" }}>
                      <JobMediaUpload
                        jobId={currentJob.id}
                        tier="tier4"
                        showExisting={true}
                        allowedStepTypes={['receiving', 'pre_inspection', 'ready_for_pickup', 'after_job']}
                        refreshTrigger={`${currentJob.pre_job_image_count ?? 0}:${currentJob.receiving_image_count ?? 0}:${currentJob.post_job_image_count ?? 0}`}
                        onUploadComplete={() => {
                          showSuccess("Success", "Media uploaded successfully!");
                          const jobId = selectedJobId || currentJob?.id;
                          if (jobId) fetchJobDetails(jobId, true);
                        }}
                      />
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      <style>{`
        @keyframes spin {
          to { transform: rotate(360deg); }
        }
        
        .scrollbar-custom::-webkit-scrollbar {
          width: 6px;
        }
        
        .scrollbar-custom::-webkit-scrollbar-thumb {
          background: ${theme.scrollbarThumb};
          border-radius: 3px;
        }
        
        .scrollbar-custom::-webkit-scrollbar-track {
          background: ${theme.scrollbarTrack};
        }
      `}</style>

      {/* Confirmation Modal */}
      <ConfirmationModal
        isOpen={confirmationModal.isOpen}
        title={confirmationModal.title}
        message={confirmationModal.message}
        onConfirm={handleConfirmationAction}
        onClose={closeConfirmation}
        type={confirmationModal.type}
        confirmText={confirmationModal.confirmText || "Confirm"}
        hideCancel={!!confirmationModal.hideCancel}
      />

      {/* Create New Job modal (from dashboard quick action or in-page) */}
      {showDirectJobForm && (
        <DirectJobForm
          onClose={() => setShowDirectJobForm(false)}
          onJobCreated={fetchMyData}
          tier="tier4"
          userLocationId={userLocationId}
        />
      )}
    </div>
    </CrmSkeleton>
  );
};

export default Tier4Jobs;