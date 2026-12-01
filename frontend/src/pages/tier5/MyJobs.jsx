import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { FiBriefcase, FiCheckCircle, FiAlertCircle, FiRefreshCw, FiPlay, FiSquare, FiArrowRight, FiCalendar, FiClock, FiSearch, FiFilter, FiChevronDown, FiX, FiTarget } from 'react-icons/fi';
import axios from 'axios';
import { useLocation, useSearchParams } from 'react-router-dom';
import { useTabFromUrl } from '../../hooks/useTabFromUrl';
import { useMyJobUrlState } from '../../hooks/useMyJobUrlState';

import { getApiUrl } from "../../utils/apiPrefix";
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
  CRM_FILTER_DATE_ROW,
  CRM_FILTER_TOOLBAR_ROW,
  CRM_FILTER_TOOLBAR_CLASS,
  CRM_FILTER_TOOLBAR_SINGLE_LINE,
  CRM_FILTER_TOOLBAR_SEARCH_WRAP,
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
  isRecheckStepName,
  isServiceWorkAllowed,
  getServiceWorkBlockedMessage,
  getPostJobWorkBlockedMessage,
  isJobWaitingStatus,
  JOB_WAITING_STATUS_MESSAGE,
  getJobWaitingBlockedMessage,
  resolveStepTiming,
  applyOptimisticStageStepTiming,
  formatJobStatusLabel,
} from "../../utils/jobStageSteps";
import JobOptionalFieldsSection from "../../components/jobs/JobOptionalFieldsSection";
import { hasVisibleJobOptionalFields } from "../../utils/jobOptionalFields";
import JobRequestedDeliverySection from "../../components/jobs/JobRequestedDeliverySection";
import { hasRequestedDelivery } from "../../utils/jobDeliveryFields";
import {
  TIER1_PAGE_INNER,
  TIER1_TABLE_SCROLL,
  TIER1_STATS_GRID,
  TIER1_PAGE_HEADER,
  TIER1_PAGE_ACTIONS,
  TIER1_SEARCH_FIELD,
  CRM_DETAIL_SPLIT,
  CRM_DETAIL_SPLIT_LEFT,
  CRM_MYJOBS_CURRENT_PANEL,
  CRM_MYJOBS_TIMELINE_PANEL,
  CRM_MYJOBS_TIMELINE_SCROLL,
  CRM_MYJOBS_TIMELINE_HEADER,
  CRM_MYJOBS_TIMELINE_HEADER_BADGES,
  CRM_JOB_STEP_ROW,
  CRM_JOB_STEP_MAIN,
  CRM_JOB_STEP_TITLE,
  CRM_JOB_STEP_ACTIONS,
  CRM_JOB_SERVICE_HEADER,
  CRM_JOB_SERVICE_HEADER_ACTIONS,
  CRM_JOB_BULK_CONTROLS,
  CRM_JOB_PHASE_BLOCK,
  TIER1_TWO_COL_GRID,
} from "../../utils/tier1Responsive";
import { useSilentPoll } from "../../hooks/useSilentPoll";
import { REFRESH_INTERVALS } from "../../constants/refreshIntervals";
import DrivingJobs from "../tier8/DrivingJobs";

// Tier1 Color Scheme
const COLORS = {
  background: "#FFFFFF",
  cards: "#F9F9F9",
  border: "#E5E5E5",
  title: "#1A1A1A",
  body: "#4B4B4B",
  muted: "#6B7280",
  primary: "#FF7A00",
  primaryHover: "#E56B00",
  success: "#10B981",
  warning: "#F59E0B",
  error: "#EF4444",
};

const cardColors = {
  assigned: "#0284C7",
  completed: "#16A34A",
  inProgress: "#FF7A00",
  pending: "#4F46E5",
  completionRate: "#3B82F6",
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

function getJobDisplayLabel(job) {
  if (!job) return '—';
  return job.job_code || job.human_code || `Job #${job.id}`;
}

function getLatestDelayReasonForStage(delays, stageIndex) {
  if (!Array.isArray(delays) || stageIndex == null || stageIndex < 0) return null;
  const matches = delays.filter((d) => d && Number(d.stage_index) === Number(stageIndex));
  if (matches.length === 0) return null;
  matches.sort((a, b) => new Date(b.at || 0) - new Date(a.at || 0));
  const r = matches[0].reason;
  return r && String(r).trim() ? String(r).trim() : null;
}

const Tier5MyJobs = ({ embedded = false }) => {
  const [allJobs, setAllJobs] = useState([]);
  const [jobStats, setJobStats] = useState(null);
  const [selectedJobId, setSelectedJobId] = useState(null);
  const [currentJob, setCurrentJob] = useState(null);
  const [loading, setLoading] = useState(true);
  const [jobDetailsLoading, setJobDetailsLoading] = useState(false);
  const [jobSummary, setJobSummary] = useState(null);
  const [activeTab, setActiveTab] = useState('assigned-jobs');
  const [liveElapsedMinutes, setLiveElapsedMinutes] = useState(0);
  const [liveBufferMinutes, setLiveBufferMinutes] = useState(0);
  const [startingJobId, setStartingJobId] = useState(null);
  const [waivingReimageStageIdx, setWaivingReimageStageIdx] = useState(null);
  const [delayFormStageIndex, setDelayFormStageIndex] = useState(null);
  const [delayReasonDraft, setDelayReasonDraft] = useState('');
  const [delaySubmitting, setDelaySubmitting] = useState(false);
  const [bulkServiceBusyKey, setBulkServiceBusyKey] = useState(null);
  const [filterStartDate, setFilterStartDate] = useState('');
  const [filterEndDate, setFilterEndDate] = useState('');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');

  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const isTier8 = location.pathname.includes('/tier8/');
  const jobsTabIds = useMemo(
    () => (isTier8 ? ["assigned-jobs", "current-job", "driving-jobs"] : ["assigned-jobs", "current-job"]),
    [isTier8]
  );
  useTabFromUrl(setActiveTab, jobsTabIds, {
    "driver-job": "driving-jobs",
    "driver-jobs": "driving-jobs",
  });
  const { syncJobSelectionToUrl } = useMyJobUrlState({ embedded });

  const syncDrivingJobsTabToUrl = useCallback(() => {
    const next = new URLSearchParams(searchParams);
    next.set("tab", "driving-jobs");
    next.delete("jobId");
    next.delete("id");
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams]);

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

  useEffect(() => {
    setDelayFormStageIndex(null);
    setDelayReasonDraft('');
  }, [selectedJobId, currentJob?.id]);

  const [confirmationModal, setConfirmationModal] = useState({
    isOpen: false,
    title: '',
    message: '',
    onConfirm: null,
    type: 'default',
    confirmText: 'Confirm',
    hideCancel: false,
  });

  const requestConfirmation = (title, message, onConfirm, type = 'default') => {
    setConfirmationModal({
      isOpen: true,
      title,
      message,
      onConfirm,
      type,
      confirmText: 'Confirm',
      hideCancel: false,
    });
  };

  const showJobWaitingModal = () => {
    setConfirmationModal({
      isOpen: true,
      title: 'Job is in Waiting status',
      message: JOB_WAITING_STATUS_MESSAGE,
      onConfirm: null,
      type: 'warning',
      confirmText: 'OK',
      hideCancel: true,
    });
  };

  const closeConfirmation = () => {
    setConfirmationModal(prev => ({ ...prev, isOpen: false }));
  };

  const handleConfirmationAction = () => {
    if (confirmationModal.onConfirm) {
      confirmationModal.onConfirm();
    }
    closeConfirmation();
  };

  const fetchJobDetails = async (jobId, skipLoading = false) => {
    try {
      if (!skipLoading) setJobDetailsLoading(true);
      const token = localStorage.getItem('accessToken');

      const [detailsRes, summaryRes] = await Promise.all([
        axios.get(getApiUrl(`jobs/${jobId}/details`), {
          headers: { Authorization: `Bearer ${token}` }
        }),
        axios.get(getApiUrl(`jobs/${jobId}/summary`), {
          headers: { Authorization: `Bearer ${token}` }
        }).catch(() => ({ data: {} })),
      ]);

      const jobData = detailsRes.data?.job || null;
      setCurrentJob(jobData);
      const apiSummary = summaryRes.data?.summary || null;
      if (apiSummary) setJobSummary(apiSummary);
    } catch (error) {
      console.error('Error fetching job details:', error);
      if (!skipLoading) showError("Error", 'Error loading job details: ' + (error.response?.data?.message || error.message));
    } finally {
      if (!skipLoading) setJobDetailsLoading(false);
    }
  };

  const fetchAllJobs = async () => {
    try {
      setLoading(true);
      const token = localStorage.getItem('accessToken');

      const [jobsRes, statsRes] = await Promise.allSettled([
        axios.get(getApiUrl('jobs/my-assigned'), {
          headers: { Authorization: `Bearer ${token}` }
        }),
        axios.get(getApiUrl('jobs/stats/my-jobs'), {
          headers: { Authorization: `Bearer ${token}` }
        }),
      ]);

      const jobs = jobsRes.status === 'fulfilled' ? (jobsRes.value.data?.jobs || []) : [];
      setAllJobs(jobs);
      if (statsRes.status === 'fulfilled') {
        setJobStats(statsRes.value.data?.stats || null);
      }

      const params = new URLSearchParams(location.search);
      const urlJobId = params.get('jobId') || params.get('id');

      if (urlJobId) {
        const linkedJob = jobs.find(j => String(j.id) === String(urlJobId));
        const resolvedJobId = linkedJob ? linkedJob.id : urlJobId;
        if (String(resolvedJobId) !== String(selectedJobId)) {
          setSelectedJobId(resolvedJobId);
          fetchJobDetails(resolvedJobId);
        }
        setActiveTab('current-job');
      } else if (params.get('tab') === 'driving-jobs' && location.pathname.includes('/tier8/')) {
        setActiveTab('driving-jobs');
      } else if (embedded || params.get('tab') !== 'current-job') {
        setActiveTab('assigned-jobs');
      }
    } catch (error) {
      console.error('Error fetching jobs:', error);
      showError("Error", 'Error loading jobs: ' + (error.response?.data?.message || error.message));
    } finally {
      setLoading(false);
    }
  };

  const selectedJobIdRef = useRef(null);
  selectedJobIdRef.current = selectedJobId;

  const fetchJobDetailsRef = useRef(fetchJobDetails);
  fetchJobDetailsRef.current = fetchJobDetails;

  const fetchAllJobsSilent = useCallback(async () => {
    try {
      const token = localStorage.getItem('accessToken');
      const [jobsRes, statsRes] = await Promise.allSettled([
        axios.get(getApiUrl('jobs/my-assigned'), {
          headers: { Authorization: `Bearer ${token}` }
        }),
        axios.get(getApiUrl('jobs/stats/my-jobs'), {
          headers: { Authorization: `Bearer ${token}` }
        }),
      ]);
      if (jobsRes.status === 'fulfilled') {
        setAllJobs(jobsRes.value.data?.jobs || []);
      }
      if (statsRes.status === 'fulfilled') {
        setJobStats(statsRes.value.data?.stats || null);
      }
    } catch (error) {
      console.error('Error silent-refreshing jobs list:', error);
    }
  }, []);

  useSilentPoll(() => {
    fetchAllJobsSilent();
    const jid = selectedJobIdRef.current;
    if (jid) fetchJobDetailsRef.current(jid, true);
  }, REFRESH_INTERVALS.OPERATIONAL);

  useEffect(() => {
    fetchAllJobs();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.search]);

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

  const handleJobSelect = async (jobId) => {
    setSelectedJobId(jobId);
    setActiveTab('current-job');
    syncJobSelectionToUrl(jobId, 'current-job');
    await fetchJobDetails(jobId);
  };

  const startJob = async (jobId) => {
    const jobRow = allJobs.find((j) => String(j.id) === String(jobId));
    if (!canViewerStartJobFromList(jobRow, currentStaffId)) {
      showError('Cannot start job', 'Only the staff assigned to the Receiving step can start this job.');
      return;
    }

    setStartingJobId(jobId);
    try {
      const token = localStorage.getItem('accessToken');
      setSelectedJobId(jobId);
      syncJobSelectionToUrl(jobId, 'current-job');

      await axios.patch(
        getApiUrl(`jobs/${jobId}/status`),
        { status: 'in_progress' },
        { headers: { Authorization: `Bearer ${token}` } }
      );

      setActiveTab('current-job');
      await Promise.all([
        fetchJobDetails(jobId),
        fetchAllJobsSilent(),
      ]);
    } catch (error) {
      console.error('Error starting job:', error);
      setJobDetailsLoading(false);
      showError("Error", 'Error starting job: ' + (error.response?.data?.message || error.message));
    } finally {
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
      setAllJobs((prev) =>
        prev.map((j) => {
          if (String(j.id) !== String(jobId)) return j;
          const statusLower = String(j.status || '').toLowerCase().replace(/\s+/g, '_');
          if (statusLower !== 'pending' && statusLower !== 'waiting' && statusLower !== 'not_started' && statusLower) return j;
          return { ...j, status: 'in_progress', can_start_job: false };
        })
      );
    } else {
      setAllJobs((prev) =>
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
      const jobId = selectedJobId || currentJob?.id;
      if (!jobId) {
        if (!silent) showError('Error', 'No job selected.');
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
      const stepIndexValue = stageIndex !== null ? stageIndex : (step.stage_index ?? step.step_index ?? step.step_order ?? 0);

      if (!skipRefetch) {
        applyOptimisticStepStart(jobId, step, service, stageIndex);
      }

      await axios.post(
        getApiUrl(`jobs/${jobId}/steps/start`),
        {
          jobId,
          stepName: step.name || step.step_name,
          serviceName: service ? service.name : undefined,
          stepIndex: stepIndexValue,
          isStage: stageIndex !== null,
          isBulkOperation,
        },
        { headers: { Authorization: `Bearer ${token}` } }
      );

      if (!skipRefetch) {
        await fetchJobDetails(jobId, true);
        fetchAllJobsSilent();
      }
      return true;
    } catch (error) {
      console.error('Error starting step timer:', error);
      if (!skipRefetch && (selectedJobId || currentJob?.id)) {
        await fetchJobDetails(selectedJobId || currentJob?.id, true);
      }
      if (!silent) {
        showError('Error', 'Failed to start step timer: ' + (error.response?.data?.message || error.message));
      }
      return false;
    }
  };

  const endStepTimer = async (step, service, stageIndex = null, batchOpts = {}) => {
    const skipRefetch = batchOpts.skipRefetch === true;
    const silent = batchOpts.silent === true;
    const isBulkOperation = batchOpts.isBulkOperation === true;
    try {
      const jobId = selectedJobId || currentJob?.id;
      if (!jobId) {
        if (!silent) showError('Error', 'No job selected.');
        return false;
      }
      const token = localStorage.getItem('accessToken');
      const stepIndexValue = stageIndex !== null ? stageIndex : (step.stage_index ?? step.step_index ?? step.step_order ?? 0);

      await axios.post(
        getApiUrl(`jobs/${jobId}/steps/end`),
        {
          jobId,
          stepName: step.name || step.step_name,
          serviceName: service ? service.name : undefined,
          stepIndex: stepIndexValue,
          isStage: stageIndex !== null,
          isBulkOperation,
        },
        { headers: { Authorization: `Bearer ${token}` } }
      );

      if (!skipRefetch) await fetchJobDetails(jobId, true);
      return true;
    } catch (error) {
      console.error('Error ending step timer:', error);
      if (!silent) {
        showError('Error', 'Failed to end step timer: ' + (error.response?.data?.message || error.message));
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

      await fetchJobDetails(jobId, true);
      const label = service.name ? `"${service.name}"` : 'This service';
      if (started > 0 && failed === 0) {
        showSuccess('Started', started === 1 ? `Started 1 step for ${label}.` : `Started ${started} steps for ${label}.`);
      } else if (started > 0 && failed > 0) {
        showSuccess('Partial', `Started ${started} step(s) for ${label}. ${failed} could not be started.`);
      } else if (failed > 0) {
        showError('Could not start', `No steps were started for ${label}.`);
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
            getApiUrl(`jobs/${jobId}/steps/bulk-finalize`),
            {},
            { headers: { Authorization: `Bearer ${token}` } }
          );
        } catch (finalizeErr) {
          console.error('Bulk finalize notifications:', finalizeErr);
        }
      }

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
      <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexWrap: 'wrap' }} className={CRM_JOB_BULK_CONTROLS} title="Start or end all work steps for this service (your assignments only).">
        <button
          type="button"
          onClick={() => {
            startAllWorkStepTimersForService(service, rowKey);
          }}
          disabled={startAllDisabled}
          style={{
            padding: '2px 6px',
            background: startAllDisabled ? '#e2e8f0' : '#3b82f6',
            color: startAllDisabled ? '#94a3b8' : '#fff',
            border: 'none',
            borderRadius: 4,
            fontSize: '0.65rem',
            fontWeight: 600,
            cursor: startAllDisabled ? 'not-allowed' : 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: 2,
            opacity: busyStart ? 0.75 : 1,
          }}
        >
          <FiPlay size={9} />
          {busyStart ? '…' : 'Start all'}
        </button>
        <button
          type="button"
          onClick={() => endAllWorkStepTimersForService(service, rowKey)}
          disabled={thisBusy || canEndCount === 0}
          style={{
            padding: '2px 6px',
            background: canEndCount === 0 ? '#e2e8f0' : '#10b981',
            color: canEndCount === 0 ? '#94a3b8' : '#fff',
            border: 'none',
            borderRadius: 4,
            fontSize: '0.65rem',
            fontWeight: 600,
            cursor: thisBusy || canEndCount === 0 ? 'not-allowed' : 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: 2,
            opacity: busyEnd ? 0.75 : 1,
          }}
        >
          <FiSquare size={9} />
          {busyEnd ? '…' : 'End all'}
        </button>
      </div>
    );
  };

  const handleCompleteJob = async () => {
    if (!selectedJobId) return;
    if (!jobSummary) {
      showError('Please wait', 'Job summary is still loading.');
      return;
    }
    if (jobSummary.total_steps > 0 && jobSummary.completed_steps < jobSummary.total_steps) {
      showError('Steps incomplete', 'Complete every service timeline step before completing the job.');
      return;
    }

    requestConfirmation(
      "Complete Job",
      "Are you sure you want to complete this job?\n\nA notification will be sent to supervisors for billing finalization.",
      async () => {
        try {
          const token = localStorage.getItem('accessToken');
          const response = await axios.post(
            getApiUrl(`jobs/${selectedJobId}/complete`),
            {},
            { headers: { Authorization: `Bearer ${token}` } }
          );

          if (response.data.success) {
            showSuccess("Success", 'Job completed successfully!\n\n✅ A notification has been sent to supervisors (Tier 4) and managers (Tier 2) to finalize the billing.');
            await fetchJobDetails(selectedJobId);
            await fetchAllJobs();
          }
        } catch (error) {
          console.error('Error completing job:', error);
          showError("Error", 'Failed to complete job: ' + (error.response?.data?.message || error.message));
        }
      },
      "default"
    );
  };

  const updateStageStatus = async (stageIndex, newStatus, delayReasonText) => {
    const jobId = selectedJobId || currentJob?.id;
    if (!jobId || stageIndex === null || stageIndex === undefined || stageIndex < 0) {
      if (!jobId) showError('Error', 'No job selected');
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
      const body = { stageIndex, status: newStatus };
      if (newStatus === 'Delayed') {
        body.delay_minutes = 15;
        const trimmed = delayReasonText != null ? String(delayReasonText).trim() : '';
        if (trimmed) body.delay_reason = trimmed;
      }

      await axios.patch(getApiUrl(`jobs/${jobId}/stages/status`), body, {
        headers: { Authorization: `Bearer ${token}` },
      });

      if (!selectedJobId && jobId) setSelectedJobId(jobId);
      await fetchJobDetails(jobId, true);
      if (newStatus === 'Delayed') {
        setDelayFormStageIndex(null);
        setDelayReasonDraft('');
        showSuccess('Delay reported', 'Reason saved. Tier 2–4 have been notified.');
      }
    } catch (error) {
      console.error('Error updating stage status:', error);
      showError("Error", 'Failed to update stage status');
    } finally {
      if (newStatus === 'Delayed') setDelaySubmitting(false);
    }
  };

  const handleWaiveReimage = async (stageIndex) => {
    if (!selectedJobId || stageIndex === null || stageIndex === undefined || stageIndex < 0) return;
    setWaivingReimageStageIdx(stageIndex);
    try {
      const token = localStorage.getItem('accessToken');
      await axios.post(
        getApiUrl(`jobs/${selectedJobId}/stages/reimage-waive`),
        { stageIndex },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      showSuccess('Updated', 'Re-image marked as not needed.');
      await fetchJobDetails(selectedJobId, true);
    } catch (error) {
      showError('Error', error.response?.data?.message || error.message);
    } finally {
      setWaivingReimageStageIdx(null);
    }
  };

  const truncateText = (text, maxLength = 30) => {
    if (!text) return '';
    return text.length <= maxLength ? text : text.substring(0, maxLength) + '...';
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
    const stLower = String(step?.status || '').toLowerCase();
    const stepNameForStage = step.name || step.step_name || '';
    const serviceNameForStage = service?.name || step.service_name || null;
    const resolvedStageIndex = resolveStageIndexInJob(currentJob?.stages, {
      isStage,
      stageIndex,
      stepName: stepNameForStage,
      serviceName: serviceNameForStage,
    });
    const stepTiming = resolveStepTiming(step, currentJob?.stages, resolvedStageIndex);
    const isCompletedRaw =
      stepTiming?.completed_at || step.status === 'Done' || step.status === 'Completed' || isWaived;
    const isCompleted = isCompletedRaw && !needsMandatoryImages;
    const isRunningByTiming =
      !isCompleted &&
      (!!(stepTiming?.started_at && !stepTiming?.completed_at) ||
        stLower === 'in progress' ||
        stLower === 'in_progress');
    const isAssignedToMe = isStepAssignedToCurrentViewer(step, service, currentJob);
    const effectiveStageIndex = isStage ? (stageIndex ?? stepIdx) : null;
    const canWaiveReimage = canViewerWaiveReimage(currentJob);
    const timingStatus = stepTiming?.completed_at ? 'Completed' : (stepTiming?.started_at ? 'In Progress' : undefined);
    const derivedStatus = isWaived
      ? 'Not Needed'
      : needsMandatoryImages && (stLower === 'completed' || stLower === 'done')
        ? (isRunningByTiming ? 'In Progress' : (step.status || 'Waiting'))
      : (timingStatus || step.status || 'Waiting');

    const savedDelayReason = getLatestDelayReasonForStage(currentJob?.delays, resolvedStageIndex);
    const stageRowDelayed = currentJob?.stages?.[resolvedStageIndex]?.status === 'Delayed';
    const showDelayForm = delayFormStageIndex === resolvedStageIndex && resolvedStageIndex >= 0;

    return (
      <div key={`step-${stepIdx}-${step.id || stepIdx}`} style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
      <div className={CRM_JOB_STEP_ROW} style={{
        padding: '6px 8px',
        background: isCompleted ? '#f0fdf4' : (isRunningByTiming ? '#fff7ed' : (isAssignedToMe ? '#FFF7ED' : COLORS.cards)),
        borderRadius: '4px',
        borderLeft: `3px solid ${isCompleted ? COLORS.success : (isRunningByTiming ? '#f97316' : (isAssignedToMe ? COLORS.primary : COLORS.border))}`,
        opacity: isCompleted ? 0.7 : 1,
        fontSize: '0.8rem',
      }}>
        <div style={{ flexShrink: 0 }}>
          {isCompleted ? (
            <FiCheckCircle size={14} color={COLORS.success} />
          ) : isRunningByTiming ? (
            <div style={{
              width: '8px',
              height: '8px',
              borderRadius: '50%',
              background: '#f97316',
            }} />
          ) : (
            <div style={{
              width: '8px',
              height: '8px',
              borderRadius: '50%',
              background: isAssignedToMe ? COLORS.primary : COLORS.border,
            }} />
          )}
        </div>

        <div className={CRM_JOB_STEP_MAIN}>
          <div className={CRM_JOB_STEP_TITLE} style={{ fontWeight: 600, color: COLORS.title }} title={stepName}>
            {truncateText(stepName)}
          </div>
          {step.assigned_staff && (
            <div style={{ fontSize: '0.7rem', color: COLORS.muted }}>
              👤 {step.assigned_staff.name}
            </div>
          )}
          {step.assigned_groups && step.assigned_groups.length > 0 && (
            <div style={{ fontSize: '0.7rem', color: COLORS.muted, marginTop: '2px' }}>
              {step.assigned_groups.map((group, idx) => (
                <div key={idx} style={{ marginBottom: '2px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                    <span>👥</span>
                    <span style={{ fontWeight: 600, color: '#92400e' }}>
                      {group.group_name || group.group_id || 'Unknown Group'}
                    </span>
                  </div>
                  {group.members && group.members.length > 0 && (
                    <div style={{
                      fontSize: '0.65rem',
                      color: '#78350f',
                      paddingLeft: '16px',
                      display: 'flex',
                      flexWrap: 'wrap',
                      gap: '4px',
                      marginTop: '2px'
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
          {stepTiming && (stepTiming.started_at || stepTiming.completed_at) && (
            <div style={{ fontSize: '0.65rem', color: COLORS.muted, marginTop: '2px' }}>
              {stepTiming.started_at && `Started: ${formatTime(stepTiming.started_at)}`}
              {stepTiming.completed_at && ` • Done: ${formatTime(stepTiming.completed_at)}`}
              {stepTiming.duration_minutes ? ` • ${formatDuration(stepTiming.duration_minutes)}` : ''}
            </div>
          )}
        </div>

        <div className={CRM_JOB_STEP_ACTIONS}>
          {isAssignedToMe && <span style={{ background: COLORS.success, color: 'white', padding: '2px 6px', borderRadius: '8px', fontSize: '0.6rem', fontWeight: 600 }}>You</span>}

          {isStage && isWaived && (
            <span style={{
              padding: '2px 6px',
              borderRadius: '3px',
              fontSize: '0.6rem',
              fontWeight: 600,
              background: '#E2E8F0',
              color: '#475569',
              whiteSpace: 'nowrap'
            }}>
              Not needed
            </span>
          )}
          {isStage && !isWaived && isAssignedToMe && (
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
                border: `1px solid ${COLORS.border}`,
                borderRadius: '3px',
                fontSize: '0.65rem',
                background: postJobDropdownDisabled ? '#f1f5f9' : 'white',
                cursor: postJobDropdownDisabled ? 'not-allowed' : 'pointer',
                opacity: postJobDropdownDisabled ? 0.6 : 1,
              }}
              disabled={currentJob?.status === 'completed' || (!!postJobWorkBlockedMsg && !jobWaitingBlockedMsg)}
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
                padding: '2px 6px',
                background: '#64748B',
                color: 'white',
                border: 'none',
                borderRadius: '3px',
                fontSize: '0.6rem',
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
            const isRunning =
              (stepTiming?.started_at && !stepTiming?.completed_at) ||
              (step.status === 'In Progress' || step.status === 'in_progress');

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
                    startStepTimer(step, service, isStage ? effectiveStageIndex : null);
                  }
                }}
                disabled={startDisabled}
                title={startBlockedMsg || undefined}
                style={{
                  padding: '2px 6px',
                  background: startLooksBlocked ? '#94a3b8' : COLORS.primary,
                  color: 'white',
                  border: 'none',
                  borderRadius: '3px',
                  fontSize: '0.65rem',
                  fontWeight: 600,
                  cursor: startDisabled ? 'not-allowed' : 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '2px',
                }}>
                <FiPlay size={10} /> Start
              </button>
            ) : (
              <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexWrap: 'wrap' }}>
                {relaxBulkAssignment && resolvedStageIndex >= 0 && currentJob?.status !== 'completed' && !showDelayForm && (
                  <button
                    type="button"
                    onClick={() => {
                      setDelayFormStageIndex(resolvedStageIndex);
                      setDelayReasonDraft('');
                    }}
                    style={{
                      padding: '2px 6px',
                      background: COLORS.warning,
                      color: 'white',
                      border: 'none',
                      borderRadius: '3px',
                      fontSize: '0.65rem',
                      fontWeight: 600,
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '2px',
                    }}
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
                    endStepTimer(step, service, isStage ? effectiveStageIndex : null);
                  }}
                  disabled={needsMandatoryImages}
                  title={needsMandatoryImages ? mandatoryImagesMessage : undefined}
                  style={{
                    padding: '2px 6px',
                    background: needsMandatoryImages ? '#94a3b8' : COLORS.success,
                    color: 'white',
                    border: 'none',
                    borderRadius: '3px',
                    fontSize: '0.65rem',
                    fontWeight: 600,
                    cursor: needsMandatoryImages ? 'not-allowed' : 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '2px',
                    opacity: needsMandatoryImages ? 0.75 : 1,
                  }}
                >
                  <FiSquare size={10} /> End
                </button>
              </div>
            );
          })()}
        </div>
      </div>
      {showDelayForm && (
        <div
          style={{
            margin: '0 6px 6px',
            padding: '8px',
            background: '#FFFBEB',
            border: `1px solid ${COLORS.warning}`,
            borderRadius: '4px',
          }}
        >
          <div style={{ fontSize: '0.65rem', fontWeight: 600, color: COLORS.title, marginBottom: '4px' }}>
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
              fontSize: '0.75rem',
              padding: '6px',
              borderRadius: '4px',
              border: `1px solid ${COLORS.border}`,
              resize: 'vertical',
              minHeight: '44px',
            }}
          />
          <div style={{ display: 'flex', gap: '6px', marginTop: '6px', flexWrap: 'wrap' }}>
            <button
              type="button"
              disabled={delaySubmitting}
              onClick={() => updateStageStatus(resolvedStageIndex, 'Delayed', delayReasonDraft)}
              style={{
                padding: '4px 10px',
                background: COLORS.warning,
                color: 'white',
                border: 'none',
                borderRadius: '4px',
                fontSize: '0.65rem',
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
                padding: '4px 10px',
                background: '#E5E5E5',
                color: COLORS.title,
                border: 'none',
                borderRadius: '4px',
                fontSize: '0.65rem',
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
        <div style={{ fontSize: '0.65rem', color: COLORS.error, padding: '0 8px 4px', fontWeight: 500 }}>
          {savedDelayReason ? `Delay: ${savedDelayReason}` : 'Step marked delayed'}
        </div>
      )}
      {needsMandatoryImages && !isCompleted && (
        <div style={{ fontSize: '0.65rem', color: COLORS.error, padding: '0 8px 4px', fontWeight: 500 }}>
          {mandatoryImagesMessage}
        </div>
      )}
      </div>
    );
  };

  const getStatusColor = (status) => {
    const s = String(status || '').toLowerCase().replace(/\s+/g, '_');
    switch (s) {
      case 'completed': return COLORS.success;
      case 'in_progress': return COLORS.warning;
      case 'waiting': return '#64748B';
      case 'not_started':
      case 'pending': return COLORS.muted;
      case 'delayed': return COLORS.error;
      default: return COLORS.muted;
    }
  };

  const formatStatusLabel = (status) => {
    const label = formatJobStatusLabel(status || "pending");
    return label.length > 14 ? `${label.slice(0, 13)}…` : label;
  };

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

  /** Every required timeline step must be done before complete (re-image is optional). */
  const allTimelineStepsComplete = useMemo(() => {
    if (!jobSummary) return false;
    const { total_steps: total, completed_steps: done } = jobSummary;
    if (total <= 0) return true;
    return done >= total;
  }, [jobSummary]);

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

  const totalAssigned = allJobs.length;
  const notStartedCount = allJobs.filter(j => {
    const s = j.status?.toLowerCase()?.replace(/\s+/g, '_');
    return s === 'not_started' || s === 'pending' || !s;
  }).length;
  const waitingCount = allJobs.filter(j => j.status?.toLowerCase()?.replace(/\s+/g, '_') === 'waiting').length;
  const inProgressCount = allJobs.filter(j => j.status === 'in_progress').length;
  const completedCount = allJobs.filter(j => j.status === 'completed').length;
  const pendingCount = notStartedCount;
  const completionRateDisplay =
    jobStats?.completion_rate != null && jobStats.completion_rate !== ''
      ? `${jobStats.completion_rate}%`
      : totalAssigned > 0
        ? `${((completedCount / totalAssigned) * 100).toFixed(2)}%`
        : '0%';

  const filteredAssignedJobs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allJobs.filter((job) => {
      if (q) {
        const vehicleDetail = [job.vehicle_make, job.vehicle_model].filter(Boolean).join(' ').toLowerCase();
        const matchesSearch = (
          (job.job_code || job.human_code || '').toLowerCase().includes(q) ||
          (job.customer_name || '').toLowerCase().includes(q) ||
          (job.vehicle || '').toLowerCase().includes(q) ||
          (job.vehicle_plate || '').toLowerCase().includes(q) ||
          vehicleDetail.includes(q) ||
          (job.bay || '').toLowerCase().includes(q)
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

      return timestampInDateRange(job.created_at, filterStartDate, filterEndDate);
    });
  }, [allJobs, search, filter, filterStartDate, filterEndDate]);

  return (
    <CrmSkeleton name="tier5-myjobs" loading={loading && activeTab !== 'driving-jobs'} layout="tier5-myjobs">
    <div className={embedded ? undefined : TIER1_PAGE_INNER} style={{ padding: embedded ? 0 : '12px', background: COLORS.background, minHeight: embedded ? 'auto' : '100vh', fontFamily: 'system-ui, sans-serif', maxWidth: '100%', boxSizing: 'border-box', overflowX: 'hidden' }}>
      {!embedded && (
      <>
      {/* Header */}
      <div className={TIER1_PAGE_HEADER} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', padding: '10px 12px', background: COLORS.cards, borderRadius: '6px', border: `1px solid ${COLORS.border}`, flexWrap: 'wrap', gap: '8px' }}>
        <div>
          <h1 className="crm-page-header__title">
            {activeTab === 'driving-jobs' ? 'Driver Job' : 'My Assigned Jobs'}
          </h1>
          <p className="crm-page-header__subtitle">
            {activeTab === 'driving-jobs'
              ? 'Branch vehicle relocation — parking ↔ workshop'
              : 'Track and manage your job assignments'}
          </p>
        </div>
        {activeTab !== 'driving-jobs' && (
        <div className={TIER1_PAGE_ACTIONS}>
        <button onClick={fetchAllJobs} style={{
          display: 'flex',
          alignItems: 'center',
          gap: '4px',
          padding: '6px 12px',
          background: 'white',
          border: `1px solid ${COLORS.primary}`,
          borderRadius: '4px',
          color: COLORS.primary,
          fontSize: '0.75rem',
          fontWeight: 600,
          cursor: 'pointer',
        }}>
          <FiRefreshCw size={12} /> Refresh
        </button>
        </div>
        )}
      </div>
      </>
      )}

      {/* Tabs — always visible (matches tier 4/5) */}
      <div style={{ 
        display: 'flex', 
        gap: 0, 
        marginBottom: '12px', 
        borderBottom: `2px solid ${COLORS.border}`,
        overflowX: 'auto',
        overflowY: 'hidden',
        WebkitOverflowScrolling: 'touch',
        scrollbarWidth: 'none',
        msOverflowStyle: 'none',
      }} className="tier1-tabs-scroll">
        <button
          onClick={() => {
            setActiveTab('assigned-jobs');
            syncJobSelectionToUrl(null, 'assigned-jobs');
          }}
          style={{
            padding: '8px 16px',
            background: 'none',
            border: 'none',
            borderBottom: `2px solid ${activeTab === 'assigned-jobs' ? COLORS.primary : 'transparent'}`,
            color: activeTab === 'assigned-jobs' ? COLORS.primary : COLORS.muted,
            fontSize: '0.8rem',
            fontWeight: 600,
            cursor: 'pointer',
            marginBottom: '-2px',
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
            padding: '8px 16px',
            background: 'none',
            border: 'none',
            borderBottom: `2px solid ${activeTab === 'current-job' ? COLORS.primary : 'transparent'}`,
            color: activeTab === 'current-job' ? COLORS.primary : COLORS.muted,
            fontSize: '0.8rem',
            fontWeight: 600,
            cursor: selectedJobId ? 'pointer' : 'not-allowed',
            marginBottom: '-2px',
            opacity: selectedJobId ? 1 : 0.5,
            whiteSpace: 'nowrap',
            flexShrink: 0,
          }}
        >
          Current Job
        </button>
        {isTier8 && (
          <button
            type="button"
            onClick={() => {
              setActiveTab('driving-jobs');
              syncDrivingJobsTabToUrl();
            }}
            style={{
              padding: '8px 16px',
              background: 'none',
              border: 'none',
              borderBottom: `2px solid ${activeTab === 'driving-jobs' ? COLORS.primary : 'transparent'}`,
              color: activeTab === 'driving-jobs' ? COLORS.primary : COLORS.muted,
              fontSize: '0.8rem',
              fontWeight: 600,
              cursor: 'pointer',
              marginBottom: '-2px',
              whiteSpace: 'nowrap',
              flexShrink: 0,
            }}
          >
            Driver Job
          </button>
        )}
        {embedded && (
          <button
            type="button"
            onClick={fetchAllJobs}
            style={{
              marginLeft: 'auto',
              display: 'flex',
              alignItems: 'center',
              gap: '4px',
              padding: '6px 10px',
              background: 'white',
              border: `1px solid ${COLORS.border}`,
              borderRadius: '4px',
              color: COLORS.muted,
              fontSize: '0.75rem',
              fontWeight: 600,
              cursor: 'pointer',
              flexShrink: 0,
            }}
          >
            <FiRefreshCw size={12} /> Refresh
          </button>
        )}
      </div>

      {isTier8 && activeTab === 'driving-jobs' ? (
        <DrivingJobs embedded />
      ) : activeTab === 'assigned-jobs' && allJobs.length === 0 ? (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', padding: '40px', background: COLORS.cards, borderRadius: '6px', border: `1px solid ${COLORS.border}` }}>
          <FiAlertCircle size={40} color={COLORS.muted} />
          <h3 style={{ margin: '8px 0 4px 0', color: COLORS.muted, fontSize: '0.95rem' }}>No Assigned Jobs</h3>
          <p style={{ margin: 0, color: COLORS.muted, fontSize: '0.8rem' }}>You don&apos;t have any jobs assigned</p>
        </div>
      ) : (
        <>
          {/* Assigned Jobs Tab */}
          {activeTab === 'assigned-jobs' && (
            <>
              {/* KPI Cards */}
              <div className={TIER1_STATS_GRID} style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
                gap: 8,
                marginBottom: 12,
              }}>
                {[
                  {
                    label: "Assigned Jobs",
                    value: totalAssigned,
                    color: cardColors.assigned,
                    icon: FiBriefcase,
                    description: "Total assigned",
                  },
                  {
                    label: "Completed",
                    value: completedCount,
                    color: cardColors.completed,
                    icon: FiCheckCircle,
                    description: "Jobs finished",
                  },
                  {
                    label: "In Progress",
                    value: inProgressCount,
                    color: cardColors.inProgress,
                    icon: FiClock,
                    description: "Currently working",
                  },
                  {
                    label: "Pending",
                    value: pendingCount,
                    color: cardColors.pending,
                    icon: FiClock,
                    description: "Waiting to start",
                  },
                  {
                    label: "Completion Rate",
                    value: completionRateDisplay,
                    color: cardColors.completionRate,
                    icon: FiTarget,
                    description: "Of assigned jobs",
                  },
                ].map((stat, index) => (
                  <div
                    key={index}
                    style={{
                      background: COLORS.background,
                      padding: "12px",
                      borderRadius: 8,
                      border: `1px solid ${COLORS.border}`,
                      transition: "all 0.2s ease",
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
                          marginBottom: 2,
                        }}>
                          {stat.value}
                        </div>
                        <div style={{
                          fontSize: 11,
                          color: COLORS.muted,
                          fontWeight: 600,
                          marginBottom: 2,
                        }}>
                          {stat.label}
                        </div>
                        <div style={{
                          fontSize: 10,
                          color: COLORS.muted,
                          fontWeight: 500,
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
                background: COLORS.background,
                borderRadius: 8,
                padding: "12px 16px",
                marginBottom: 12,
                border: `1px solid ${COLORS.border}`,
              }}>
                <div className={`${CRM_FILTER_TOOLBAR_CLASS} ${CRM_FILTER_TOOLBAR_SINGLE_LINE}`} style={{ ...CRM_FILTER_TOOLBAR_ROW, gap: "8px" }}>
                  <div style={{ ...CRM_FILTER_TOOLBAR_SEARCH_WRAP, minWidth: 0 }} className={TIER1_SEARCH_FIELD}>
                    <FiSearch
                      style={{
                        position: "absolute",
                        left: 12,
                        top: "50%",
                        transform: "translateY(-50%)",
                        color: COLORS.muted,
                        fontSize: 14,
                        zIndex: 2,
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
                        border: `1px solid ${COLORS.border}`,
                        background: COLORS.background,
                        fontSize: "0.75rem",
                        fontWeight: 500,
                        outline: "none",
                      }}
                      onFocus={(e) => { e.currentTarget.style.borderColor = COLORS.primary; }}
                      onBlur={(e) => { e.currentTarget.style.borderColor = COLORS.border; }}
                    />
                  </div>

                  <div className="crm-filter-date-row" style={{ ...CRM_FILTER_DATE_ROW, gap: 8 }}>
                    <span style={{ fontSize: "0.75rem", fontWeight: 600, color: COLORS.muted, whiteSpace: "nowrap", flexShrink: 0 }}>Created</span>
                    <div style={{ position: "relative", flexShrink: 0, minWidth: "120px" }}>
                      <input
                        type="date"
                        value={filterStartDate}
                        onChange={(e) => setFilterStartDate(e.target.value)}
                        title="From"
                        style={crmFilterDateInputStyle({
                          padding: "6px 8px 6px 28px",
                          borderRadius: 6,
                          border: `1px solid ${COLORS.border}`,
                          fontSize: "0.75rem",
                          width: "100%",
                        })}
                      />
                      <FiCalendar size={14} style={{ position: "absolute", left: 8, top: "50%", transform: "translateY(-50%)", opacity: 0.7, pointerEvents: "none" }} />
                    </div>
                    <div style={{ position: "relative", flexShrink: 0, minWidth: "120px" }}>
                      <input
                        type="date"
                        value={filterEndDate}
                        onChange={(e) => setFilterEndDate(e.target.value)}
                        title="To"
                        style={crmFilterDateInputStyle({
                          padding: "6px 8px 6px 28px",
                          borderRadius: 6,
                          border: `1px solid ${COLORS.border}`,
                          fontSize: "0.75rem",
                          width: "100%",
                        })}
                      />
                      <FiCalendar size={14} style={{ position: "absolute", left: 8, top: "50%", transform: "translateY(-50%)", opacity: 0.7, pointerEvents: "none" }} />
                    </div>
                  </div>

                  <div style={{ position: "relative", flexShrink: 0, minWidth: "140px" }}>
                    <select
                      value={filter}
                      onChange={(e) => setFilter(e.target.value)}
                      style={{
                        padding: "8px 32px 8px 28px",
                        borderRadius: 6,
                        border: `1px solid ${COLORS.border}`,
                        background: COLORS.background,
                        fontSize: "0.75rem",
                        fontWeight: 500,
                        color: filter !== 'all' ? COLORS.title : COLORS.muted,
                        cursor: "pointer",
                        outline: "none",
                        appearance: "none",
                        width: "100%",
                      }}
                      onFocus={(e) => { e.currentTarget.style.borderColor = COLORS.primary; }}
                      onBlur={(e) => { e.currentTarget.style.borderColor = COLORS.border; }}
                    >
                      <option value="all">All ({allJobs.length})</option>
                      <option value="not_started">Not Started ({notStartedCount})</option>
                      <option value="waiting">Waiting ({waitingCount})</option>
                      <option value="in_progress">In Progress ({inProgressCount})</option>
                      <option value="completed">Completed ({completedCount})</option>
                    </select>
                    <FiFilter
                      style={{
                        position: "absolute",
                        left: 8,
                        top: "50%",
                        transform: "translateY(-50%)",
                        color: filter !== 'all' ? COLORS.primary : COLORS.muted,
                        fontSize: 14,
                        pointerEvents: "none",
                      }}
                    />
                    <FiChevronDown
                      style={{
                        position: "absolute",
                        right: 8,
                        top: "50%",
                        transform: "translateY(-50%)",
                        color: COLORS.muted,
                        fontSize: 12,
                        pointerEvents: "none",
                      }}
                    />
                  </div>

                  {(filter !== 'all' || search || filterStartDate || filterEndDate) && (
                    <button
                      onClick={() => { setFilter('all'); setSearch(''); setFilterStartDate(''); setFilterEndDate(''); }}
                      style={{
                        padding: "6px 12px",
                        borderRadius: 6,
                        border: `1px solid ${COLORS.border}`,
                        background: COLORS.background,
                        color: COLORS.muted,
                        fontSize: "0.75rem",
                        fontWeight: 500,
                        cursor: "pointer",
                        display: "flex",
                        alignItems: "center",
                        gap: 4,
                        flexShrink: 0,
                      }}
                    >
                      <FiX size={14} /> Clear
                    </button>
                  )}
                </div>
              </div>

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
                  {filteredAssignedJobs.length === 0 ? (
                    <tr>
                      <td colSpan={7} style={{ padding: "28px 16px", textAlign: "center", color: COLORS.muted, fontSize: "0.8rem" }}>
                        No jobs match your filters. Adjust the search or filters above.
                      </td>
                    </tr>
                  ) : filteredAssignedJobs.map((job) => {
                    const vehicleLine = job.vehicle_plate || job.vehicle || "N/A";
                    const vehicleDetail = [job.vehicle_make, job.vehicle_model].filter(Boolean).join(" ").trim();
                    const vehicleTitle = [vehicleLine, vehicleDetail].filter(Boolean).join(" · ");
                    const jobLabel = getJobDisplayLabel(job);
                    const createdParts = formatJobDateTimeParts(getJobTimestamp(job));
                    return (
                    <tr key={job.id} style={{ background: selectedJobId === job.id ? "#FFF7ED" : "white", borderBottom: `1px solid ${COLORS.border}` }}>
                      <td style={{ ...staffTdFixed() }}>
                        <span style={{ background: COLORS.primary, color: "white", padding: "3px 6px", borderRadius: "4px", fontWeight: 600, fontSize: "10px", display: "inline-block", maxWidth: "100%", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", verticalAlign: "middle" }} title={jobLabel}>
                          {jobLabel}
                        </span>
                      </td>
                      <td style={{ ...staffTdFixed(), color: COLORS.title }} title={job.customer_name || ""}>{job.customer_name || "N/A"}</td>
                      <td style={{ ...staffTdFixed(), color: COLORS.title }} title={vehicleTitle}>
                        {vehicleLine}
                      </td>
                      <td style={{ ...staffTdFixed(), color: job.bay ? COLORS.title : COLORS.muted }} title={job.bay || "Not assigned"}>{job.bay || "Not assigned"}</td>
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
                              border: `1px solid ${COLORS.border}`,
                              maxWidth: "100%",
                            }}
                          >
                            <span style={{ fontWeight: 700, fontSize: "9px", color: COLORS.title }}>
                              {createdParts.dateLine}
                            </span>
                            <span
                              style={{
                                fontSize: "9px",
                                color: COLORS.muted,
                                fontVariantNumeric: "tabular-nums",
                                fontWeight: 600,
                              }}
                            >
                              {createdParts.timeLine}
                            </span>
                          </div>
                        ) : (
                          <span style={{ color: COLORS.muted, fontSize: "10px" }}>—</span>
                        )}
                      </td>
                      <td style={staffTdFixed()}>
                        <span
                          title={job.status || "Pending"}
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
                            background: `${getStatusColor(job.status)}15`,
                            color: getStatusColor(job.status),
                            border: `1px solid ${getStatusColor(job.status)}40`,
                          }}
                        >
                          {formatStatusLabel(job.status || "pending")}
                        </span>
                      </td>
                      <td style={{ ...staffTdFixed(), overflow: "visible" }}>
                        {canViewerStartJobFromList(job, currentStaffId) ? (
                          startingJobId === job.id ? (
                            <button disabled style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              gap: '4px',
                              padding: '5px 10px',
                              minWidth: '72px',
                              background: COLORS.primary,
                              color: 'white',
                              border: 'none',
                              borderRadius: '4px',
                              fontSize: '0.75rem',
                              fontWeight: 600,
                              cursor: 'not-allowed',
                              opacity: 0.9,
                            }}>
                              <span style={{
                                width: '14px',
                                height: '14px',
                                border: `2px solid ${COLORS.border}`,
                                borderTopColor: 'white',
                                borderRadius: '50%',
                                animation: 'spin 0.8s linear infinite',
                              }} />
                            </button>
                          ) : (
                          <button
                            onClick={() => startJob(job.id)}
                            disabled={!!startingJobId}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: '4px',
                              padding: '5px 10px',
                              background: COLORS.primary,
                              color: 'white',
                              border: 'none',
                              borderRadius: '4px',
                              fontSize: '0.75rem',
                              fontWeight: 600,
                              cursor: startingJobId ? 'not-allowed' : 'pointer',
                              opacity: startingJobId ? 0.7 : 1,
                            }}
                          >
                            <FiPlay size={12} /> Start
                          </button>
                          )
                        ) : (
                          <button onClick={() => handleJobSelect(job.id)} style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '4px',
                            padding: '5px 10px',
                            background: 'white',
                            color: COLORS.primary,
                            border: `1px solid ${COLORS.primary}`,
                            borderRadius: '4px',
                            fontSize: '0.75rem',
                            fontWeight: 600,
                            cursor: 'pointer',
                          }}>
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
            </>
          )}

          {/* Current Job Tab */}
          {activeTab === 'current-job' && (
            <div className={CRM_MYJOBS_CURRENT_PANEL} style={{ background: 'white', borderRadius: '6px', border: `1px solid ${COLORS.border}` }}>
              {jobDetailsLoading ? (
                <CrmSkeleton name="tier5-myjobs-details" loading layout="tier5-myjobs-details">
                  <div style={{ padding: "40px" }} />
                </CrmSkeleton>
              ) : !currentJob ? (
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', padding: '40px' }}>
                  <FiAlertCircle size={40} color={COLORS.muted} />
                  <h3 style={{ margin: '8px 0 4px 0', color: COLORS.muted, fontSize: '0.95rem' }}>No Job Selected</h3>
                  <p style={{ margin: 0, color: COLORS.muted, fontSize: '0.8rem' }}>Select a job from the Assigned Jobs tab</p>
                </div>
              ) : (
                <div className={`${CRM_DETAIL_SPLIT} ${CRM_MYJOBS_CURRENT_PANEL}`} style={{ gap: '12px', padding: '12px' }}>
                  {/* Left Column - Timeline */}
                  <div className={CRM_DETAIL_SPLIT_LEFT} style={{
                      display: 'flex',
                      flexDirection: 'column',
                      alignSelf: 'stretch',
                      minHeight: 0,
                      height: '100%',
                    }}>
                    <div
                      className={CRM_MYJOBS_TIMELINE_PANEL}
                      style={{
                        flex: 1,
                        display: 'flex',
                        flexDirection: 'column',
                        minHeight: 0,
                        border: `1px solid ${COLORS.border}`,
                        borderRadius: '8px',
                        background: '#FFFFFF',
                        boxShadow: '0 1px 3px rgba(0,0,0,0.06)',
                        padding: '12px',
                      }}
                    >
                    <div style={{ marginBottom: '6px' }}>
                      <h2 style={{ margin: 0, fontSize: '1rem', fontWeight: 700, color: COLORS.primary }}>
                        {getJobDisplayLabel(currentJob)}
                      </h2>
                    </div>
                    <div className={CRM_MYJOBS_TIMELINE_HEADER} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px', flexWrap: 'wrap', gap: 8 }}>
                      <h3 style={{ margin: 0, fontSize: '0.9rem', fontWeight: 600, color: COLORS.title }}>Service Steps</h3>
                      <div className={CRM_MYJOBS_TIMELINE_HEADER_BADGES} style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
                        <CreationTimer job={currentJob} variant="compact" />
                        <LiveTimer 
                          startTime={getJobStartTime(currentJob)} 
                          status={currentJob?.status}
                          bufferMinutes={liveBufferMinutes}
                          variant="compact"
                          showIdle={currentJob?.status !== 'completed'}
                        />
                      </div>
                    </div>

                    <div className={CRM_MYJOBS_TIMELINE_SCROLL} style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '10px', minHeight: 0 }}>
                      {/* Pre-Job Steps */}
                      {currentJob.pre_job_steps?.length > 0 && (
                        <div className={CRM_JOB_PHASE_BLOCK} style={{ background: COLORS.cards, borderRadius: '4px', padding: '8px', borderLeft: `3px solid ${COLORS.primary}` }}>
                          <div style={{ fontWeight: 600, fontSize: '0.8rem', color: COLORS.title, marginBottom: '6px', paddingBottom: '4px', borderBottom: `1px solid ${COLORS.border}` }}>Pre-Job Steps</div>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                            {currentJob.pre_job_steps.map((step, idx) => {
                              const stageIndex = currentJob.stages?.findIndex(
                                (s) => s && String(s.name || '').trim() === String(step.name || '').trim()
                              ) ?? -1;
                              return renderStepItem(step, idx, null, true, stageIndex >= 0 ? stageIndex : null);
                            })}
                          </div>
                        </div>
                      )}

                      {/* Service Steps */}
                      {currentJob.services_by_category && currentJob.category_order?.length > 0 ? (
                        currentJob.category_order.map((category) => {
                          const categoryServices = currentJob.services_by_category[category] || [];
                          return categoryServices.length > 0 ? (
                            <div key={category} className={CRM_JOB_PHASE_BLOCK} style={{ background: COLORS.cards, borderRadius: '4px', padding: '8px', borderLeft: `3px solid ${COLORS.primary}` }}>
                              <div style={{ fontWeight: 600, fontSize: '0.8rem', color: COLORS.title, marginBottom: '6px', paddingBottom: '4px', borderBottom: `1px solid ${COLORS.border}` }}>{category}</div>
                              {categoryServices.map((service, sIdx) => (
                                <div key={`${service.id}-${sIdx}`} style={{ marginBottom: '6px' }}>
                                  <div className={CRM_JOB_SERVICE_HEADER} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6, marginBottom: '4px' }}>
                                    <span style={{ fontSize: '0.75rem', fontWeight: 600, color: COLORS.body }}>{service.name}</span>
                                    <div className={CRM_JOB_SERVICE_HEADER_ACTIONS} style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginLeft: 'auto' }}>
                                      {renderServiceBulkControls(service, `${category}-${sIdx}-${String(service.id ?? '')}`)}
                                      <span style={{ fontSize: '0.65rem', background: '#E0F2FE', color: '#0369A1', padding: '1px 6px', borderRadius: '8px' }}>{service.steps?.length || 0} steps</span>
                                    </div>
                                  </div>
                                  <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                                    {service.steps?.map((step, stepIdx) => renderStepItem(step, stepIdx, service, false, null))}
                                  </div>
                                </div>
                              ))}
                            </div>
                          ) : null;
                        })
                      ) : currentJob.services?.length > 0 ? (
                        currentJob.services.map((service, sIdx) => (
                          <div key={`${service.id}-${sIdx}`} className={CRM_JOB_PHASE_BLOCK} style={{ background: COLORS.cards, borderRadius: '4px', padding: '8px', borderLeft: `3px solid ${COLORS.primary}` }}>
                            <div className={CRM_JOB_SERVICE_HEADER} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6, marginBottom: '6px', paddingBottom: '4px', borderBottom: `1px solid ${COLORS.border}` }}>
                              <span style={{ fontSize: '0.8rem', fontWeight: 600, color: COLORS.title }}>{service.name}</span>
                              <div className={CRM_JOB_SERVICE_HEADER_ACTIONS} style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginLeft: 'auto' }}>
                                {renderServiceBulkControls(service, `flat-${sIdx}-${String(service.id ?? '')}`)}
                                <span style={{ fontSize: '0.65rem', background: '#E0F2FE', color: '#0369A1', padding: '1px 6px', borderRadius: '8px' }}>{service.steps?.length || 0} steps</span>
                              </div>
                            </div>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                              {service.steps?.map((step, stepIdx) => renderStepItem(step, stepIdx, service, false, null))}
                            </div>
                          </div>
                        ))
                      ) : (
                        <p style={{ color: COLORS.muted, textAlign: 'center', fontSize: '0.8rem' }}>No services assigned</p>
                      )}

                      {/* Recheck Steps */}
                      {currentJob.recheck_steps?.length > 0 && (
                        <div className={CRM_JOB_PHASE_BLOCK} style={{ background: COLORS.cards, borderRadius: '4px', padding: '8px', borderLeft: `3px solid ${COLORS.warning}` }}>
                          <div style={{ fontWeight: 600, fontSize: '0.8rem', color: COLORS.title, marginBottom: '6px', paddingBottom: '4px', borderBottom: `1px solid ${COLORS.border}` }}>Recheck Steps</div>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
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
                      {currentJob.reimage_steps?.length > 0 && (
                        <div className={CRM_JOB_PHASE_BLOCK} style={{ background: COLORS.cards, borderRadius: '4px', padding: '8px', borderLeft: `3px solid ${COLORS.success}` }}>
                          <div style={{ fontWeight: 600, fontSize: '0.8rem', color: COLORS.title, marginBottom: '6px', paddingBottom: '4px', borderBottom: `1px solid ${COLORS.border}` }}>Re-Image Steps</div>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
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

                  {/* Right Column - Info */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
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
                          padding: '10px 12px',
                          borderRadius: 6,
                          border: `1px solid ${COLORS.error}`,
                          background: '#FEF2F2',
                          color: '#991B1B',
                          fontSize: '0.75rem',
                          fontWeight: 600,
                          display: 'flex',
                          alignItems: 'flex-start',
                          gap: 8,
                        }}
                      >
                        <FiAlertCircle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontWeight: 700, marginBottom: 4 }}>
                            {delayBannerActive ? 'Delayed' : 'Delay history'}
                          </div>
                          {delayBannerActive && (
                            <div style={{ fontWeight: 500, marginBottom: 8 }}>
                              At least one step is delayed. Tier 2, 3 &amp; 4 have been notified.
                              {Number(currentJob.delay_time) > 0
                                ? ` Total delay recorded: ${currentJob.delay_time} min.`
                                : ''}
                            </div>
                          )}
                          {hasDelayLog && (
                            <div style={{ fontWeight: 500 }}>
                              <div style={{ fontWeight: 700, marginBottom: 6, fontSize: '0.65rem', textTransform: 'uppercase', letterSpacing: '0.02em' }}>
                                Delay messages
                              </div>
                              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                                {sortDelaysNewestFirst(currentJob.delays).map((d, i) => {
                                  const msg = getDelayEntryMessage(d);
                                  const by = formatDelayReporterLabel(d.staff_id, []);
                                  const when = d.at
                                    ? new Date(d.at).toLocaleString(undefined, {
                                        dateStyle: 'short',
                                        timeStyle: 'short',
                                      })
                                    : '';
                                  return (
                                    <div
                                      key={`${d.at || 'd'}-${i}`}
                                      style={{
                                        padding: '8px 10px',
                                        background: '#fff',
                                        borderRadius: 6,
                                        border: '1px solid #FECACA',
                                        color: '#7f1d1d',
                                      }}
                                    >
                                      <div style={{ fontWeight: 600, marginBottom: 4 }}>{msg}</div>
                                      <div style={{ fontSize: '0.7rem', fontWeight: 500, opacity: 0.9 }}>
                                        Delayed by: {by}
                                        {when ? ` · ${when}` : ''}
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
                    <div className={TIER1_TWO_COL_GRID} style={{ gap: '8px' }}>
                      <div style={{ background: COLORS.cards, borderRadius: '4px', padding: '10px', borderTop: `3px solid ${COLORS.success}` }}>
                        <h4 style={{ margin: '0 0 6px 0', fontSize: '0.75rem', fontWeight: 600, color: COLORS.title }}>Vehicle</h4>
                        {currentJob.vehicles ? (
                          <div style={{ fontSize: '0.7rem', color: COLORS.body, display: 'flex', flexDirection: 'column', gap: '2px' }}>
                            <div style={{ fontWeight: 600 }}>{currentJob.vehicles.plate_number || currentJob.vehicles.registration_number || 'N/A'}</div>
                            <div>{currentJob.vehicles.make} {currentJob.vehicles.model}</div>
                            <div style={{ color: COLORS.muted }}>{currentJob.vehicles.year} • {currentJob.vehicles.color}</div>
                          </div>
                        ) : <p style={{ fontSize: '0.7rem', color: COLORS.muted, margin: 0 }}>No info</p>}
                      </div>

                      {hasRequestedDelivery(currentJob) && (
                        <div style={{
                          background: COLORS.cards,
                          borderRadius: '4px',
                          padding: '10px',
                          borderTop: `3px solid #0ea5e9`,
                        }}>
                          <h4 style={{ margin: '0 0 6px 0', fontSize: '0.75rem', fontWeight: 600, color: COLORS.title }}>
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

                    {hasVisibleJobOptionalFields(currentJob, 5) && (
                      <div style={{
                        background: COLORS.cards,
                        borderRadius: '4px',
                        padding: '10px',
                        marginTop: '8px',
                        borderTop: `3px solid #8b5cf6`,
                      }}>
                        <h4 style={{ margin: '0 0 6px 0', fontSize: '0.75rem', fontWeight: 600, color: COLORS.title }}>
                          Job notes
                        </h4>
                        <JobOptionalFieldsSection
                          mode="read"
                          values={currentJob}
                          viewerTier={5}
                          showTitle={false}
                        />
                      </div>
                    )}

                    {/* Job Summary */}
                    <div style={{ background: COLORS.cards, borderRadius: '4px', padding: '10px', borderTop: `3px solid ${COLORS.warning}`, marginTop: '8px' }}>
                      <h4 style={{ margin: '0 0 8px 0', fontSize: '0.75rem', fontWeight: 600, color: COLORS.title }}>Job Summary</h4>
                      {jobSummary ? (
                        <div style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: "0.75rem" }}>
                          <div className={TIER1_TWO_COL_GRID} style={{ gap: "8px" }}>
                            <div style={{ display: "flex", justifyContent: "space-between", padding: "4px 0", borderBottom: `1px solid ${COLORS.border}` }}>
                              <span style={{ color: COLORS.muted }}>Total Steps:</span>
                              <span style={{ fontWeight: 600 }}>{jobSummary.total_steps}</span>
                            </div>
                            <div style={{ display: "flex", justifyContent: "space-between", padding: "4px 0", borderBottom: `1px solid ${COLORS.border}` }}>
                              <span style={{ color: COLORS.muted }}>Completed:</span>
                              <span style={{ fontWeight: 600, color: COLORS.success }}>{jobSummary.completed_steps}</span>
                            </div>
                            <div style={{ display: "flex", justifyContent: "space-between", padding: "4px 0", borderBottom: `1px solid ${COLORS.border}` }}>
                              <span style={{ color: COLORS.muted }}>Pending:</span>
                              <span style={{ fontWeight: 600, color: COLORS.warning }}>{jobSummary.pending_steps}</span>
                            </div>
                          </div>
                          {(jobSummary.creation_to_start_minutes != null ||
                            getCreationToStartMinutes(currentJob) != null) && (
                            <div style={{ display: "flex", justifyContent: "space-between", padding: "6px", background: "#e0f2fe", borderRadius: 4, border: "1px solid #bae6fd" }}>
                              <span style={{ color: COLORS.muted, fontWeight: 600 }}>Creation to start:</span>
                              <span style={{ fontWeight: 600, color: "#0369a1" }}>
                                {formatCreationTimerMinutes(
                                  jobSummary.creation_to_start_minutes ??
                                    getCreationToStartMinutes(currentJob)
                                )}
                              </span>
                            </div>
                          )}
                          <div style={{ display: "flex", justifyContent: "space-between", padding: "6px", background: "#f0fdf4", borderRadius: 4 }}>
                            <span style={{ color: COLORS.muted, fontWeight: 600 }}>Job time (excl. buffer):</span>
                            <span style={{ fontWeight: 600 }}>{formatDuration(liveElapsedMinutes || jobSummary.total_duration_minutes)}</span>
                          </div>
                          {(liveBufferMinutes > 0 || (jobSummary.buffer_time_minutes != null && jobSummary.buffer_time_minutes > 0)) && (
                            <div style={{ display: "flex", justifyContent: "space-between", padding: "6px", background: "#fffbeb", borderRadius: 4, border: "1px solid #fde68a" }}>
                              <span style={{ color: COLORS.muted, fontWeight: 600 }}>Buffer (idle between steps):</span>
                              <span style={{ fontWeight: 600, color: "#b45309" }}>{formatDuration(liveBufferMinutes || jobSummary.buffer_time_minutes || 0)}</span>
                            </div>
                          )}
                        </div>
                      ) : (
                        <CrmSkeleton name="tier5-myjobs-job-summary" loading layout="tier5-myjobs-job-summary">
                          <div style={{ minHeight: 92, width: "100%" }} />
                        </CrmSkeleton>
                      )}
                    </div>

                    {/* Complete Job Button */}
                    {currentJob && currentJob.status !== 'completed' && (
                      <div
                        style={{
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'center',
                          gap: 8,
                          marginTop: 4,
                        }}
                      >
                        <button
                          type="button"
                          onClick={handleCompleteJob}
                          disabled={jobDetailsLoading || !allTimelineStepsComplete}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: '6px',
                            padding: '10px 16px',
                            width: '100%',
                            background: jobDetailsLoading || !allTimelineStepsComplete ? '#94a3b8' : COLORS.success,
                            color: 'white',
                            border: 'none',
                            borderRadius: '4px',
                            fontSize: '0.85rem',
                            fontWeight: 600,
                            cursor: jobDetailsLoading || !allTimelineStepsComplete ? 'not-allowed' : 'pointer',
                            opacity: 1,
                          }}
                          onMouseEnter={(e) => {
                            if (jobDetailsLoading || !allTimelineStepsComplete) return;
                            e.currentTarget.style.background = '#059669';
                          }}
                          onMouseLeave={(e) => {
                            if (jobDetailsLoading || !allTimelineStepsComplete) return;
                            e.currentTarget.style.background = COLORS.success;
                          }}
                        >
                          <FiCheckCircle size={16} /> Complete Job
                        </button>
                        {!allTimelineStepsComplete && jobSummary && jobSummary.total_steps > 0 && (
                          <p
                            style={{
                              margin: 0,
                              fontSize: 11,
                              color: COLORS.muted,
                              textAlign: 'center',
                              maxWidth: 280,
                            }}
                          >
                            Finish all {jobSummary.total_steps} timeline steps ({jobSummary.completed_steps} done) to
                            enable completion.
                          </p>
                        )}
                      </div>
                    )}

                    {/* Job Media Upload Section */}
                    {currentJob && (
                      <div style={{ marginTop: '16px' }}>
                        <JobMediaUpload
                          jobId={currentJob.id}
                          tier={typeof window !== "undefined" && window.location.pathname.includes("/tier8/") ? "tier8" : "tier5"}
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
        </>
      )}

      <style>{`@keyframes spin { to { transform: rotate(360deg); }}`}</style>

      <ConfirmationModal
        isOpen={confirmationModal.isOpen}
        onClose={closeConfirmation}
        onConfirm={handleConfirmationAction}
        title={confirmationModal.title}
        message={confirmationModal.message}
        type={confirmationModal.type}
        confirmText={confirmationModal.confirmText || 'Confirm'}
        hideCancel={!!confirmationModal.hideCancel}
      />
    </div>
    </CrmSkeleton>
  );
};

export default Tier5MyJobs;
export { Tier5MyJobs as MyAssignedJobsWorkspace };
