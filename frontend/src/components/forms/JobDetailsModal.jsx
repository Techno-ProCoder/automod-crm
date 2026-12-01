import React, { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { FiX, FiEdit, FiSave, FiClock, FiUser, FiPlus, FiDollarSign, FiCheck, FiAlertCircle, FiAlertTriangle, FiCreditCard, FiRotateCcw, FiChevronDown, FiChevronUp, FiImage, FiDownload, FiGift, FiArrowLeft, FiSend, FiFileText } from "react-icons/fi";
import ModalHeader from "../shared/ModalHeader";
import { tier1ServicesAPI, jobsAPI, jobBillingAPI, refundsAPI, staffAPI, invoicePdfAPI, customersAPI } from "../../services/api";
import ServiceJobCardModal from "./ServiceJobCardModal";
import { getApiUrl } from "../../utils/apiPrefix";
import axios from "axios";
import PaymentBillingModal from "./PaymentBillingModal";
import ConfirmationModal from "../../components/shared/ConfirmationModal";
import { showSuccess, showError } from "../../components/shared/NotificationContainer";
import LiveTimer from "../../components/shared/LiveTimer";
import CreationTimer from "../../components/shared/CreationTimer";
import {
  getCreationToStartMinutes,
  formatCreationTimerMinutes,
} from "../../utils/jobCreationTimer";
import JobMediaUpload from "../../components/shared/JobMediaUpload";
import { useCompanyLocale } from "../../contexts/CompanyLocaleContext";
import { useAuth } from "../../contexts/AuthContext";
import JobLinkedOffersSection from "../jobs/JobLinkedOffersSection";
import JobOptionalFieldsSection from "../jobs/JobOptionalFieldsSection";
import JobRequestedDeliverySection from "../jobs/JobRequestedDeliverySection";
import { hasRequestedDelivery, requestedDeliveryForApi } from "../../utils/jobDeliveryFields";
import { moneyNumericProps } from "../../utils/numberInput";
import CrmSkeleton from "../shared/CrmSkeleton";
import {
  hasVisibleJobOptionalFields,
  jobOptionalFieldsForApi,
  readJobOptionalFields,
} from "../../utils/jobOptionalFields";
import {
  getDelayEntryMessage,
  getDelaysForStage,
  resolveStaffNameFromList,
  sortDelaysNewestFirst,
} from "../../utils/jobDelayDisplay";
import { useIsMobile } from "../../hooks/useWindowWidth";
import { TIER1_SECTION_INSET, TIER1_TABLE_SCROLL } from "../../utils/tier1Responsive";
import { filterStaffForJobAssignment } from "../../utils/staffEmploymentStatus";
import {
  fetchLocationAssignedStaffIds,
  filterGroupsByJobLocation,
  filterStaffListByJobLocation,
} from "../../utils/jobStaffAutoAllocation";
import {
  isJobStepAssignableGroup,
  isJobStepAssignableStaff,
  isPreJobStepAssignableGroup,
  isPreJobStepAssignableStaff,
  isReimageStepAssignableGroup,
  isReimageStepAssignableStaff,
} from "../../utils/jobStaffAssignmentTiers";
import {
  identifyDriverStageType,
  isDriverStepName,
  DEFAULT_DRIVER_TO_WORKSHOP_STEPS,
  DEFAULT_DRIVER_TO_PARKING_STEPS,
} from "../../utils/driverJobSteps";
import StageAssignmentSelect from "../shared/StageAssignmentSelect";
import { applyStageStatusTiming, formatJobStatusLabel } from "../../utils/jobStageSteps";

const API_BASE = import.meta.env.VITE_API_URL || "http://localhost:5000/api";

const PAYMENT_METHODS = [
  { id: 'cash', label: 'Cash', icon: '💵' },
  { id: 'card', label: 'Card', icon: '💳' },
  { id: 'online', label: 'Online', icon: '🏦' },
  { id: 'cheque', label: 'Cheque', icon: '📝' }
];


const getJobCustomerEmail = (jobData) =>
  jobData?.customer_email ?? jobData?.customers?.email ?? jobData?.customer?.email ?? null;

const hasJobRefundAmount = (jobData) => parseFloat(jobData?.refund_amount || 0) > 0;

const isJobRefundReceiptAvailable = (jobData) => {
  if (!jobData) return false;
  if (String(jobData.status || '').toLowerCase() === 'cancelled') {
    return false;
  }
  return (
    jobData.is_refunded === true ||
    jobData.is_refunded === 'true' ||
    jobData.is_refunded === 1 ||
    hasJobRefundAmount(jobData)
  );
};

const isJobRefundLocked = (jobData) => {
  if (!jobData) return false;
  const status = String(jobData.status || '').toLowerCase();
  return (
    jobData.is_refunded === true ||
    jobData.is_refunded === 'true' ||
    jobData.is_refunded === 1 ||
    hasJobRefundAmount(jobData) ||
    status === 'cancelled' ||
    status === 'refunded'
  );
};

const isZeroAdvanceCancellationFlow = (billingInfo) => {
  const totalPaid = parseFloat(billingInfo?.billing?.total_paid || 0);
  const totalRefunded = parseFloat(billingInfo?.billing?.total_refunded || 0);
  const refundableAmount = parseFloat(billingInfo?.billing?.refundable_amount || 0);
  return refundableAmount <= 0 && totalPaid === 0 && totalRefunded === 0;
};

const isTerminalJobStatus = (status) => {
  const normalized = String(status || '').toLowerCase();
  return normalized === 'cancelled' || normalized === 'refunded';
};

// Stage type identifiers
const STAGE_TYPES = {
  PRE_JOB: 'pre_job',
  DRIVER_TO_WORKSHOP: 'driver_to_workshop',
  SERVICE: 'service',
  DRIVER_TO_PARKING: 'driver_to_parking',
  RECHECK: 'recheck',
  REIMAGE: 'reimage'
};

const STAGE_NAME_SEPARATORS = /\s*[—–-]\s*/;

function parseServiceStepFromStageName(stageName) {
  if (!stageName) return { serviceName: null, stepName: stageName || "" };
  const parts = String(stageName).split(STAGE_NAME_SEPARATORS);
  if (parts.length >= 2) {
    return {
      serviceName: parts[0].trim(),
      stepName: parts.slice(1).join(" — ").trim(),
    };
  }
  return { serviceName: null, stepName: String(stageName).trim() };
}

function resolveStageServiceName(stage, servicesLists, jobServices) {
  if (stage?.service_name || stage?.serviceName) {
    return String(stage.service_name || stage.serviceName).trim();
  }

  const serviceId = stage?.serviceId ?? stage?.service_id;
  if (serviceId != null) {
    for (const servicesList of servicesLists) {
      const match = (servicesList || []).find((s) => String(s.id) === String(serviceId));
      if (match?.name) return match.name;
    }
    const jobSvc = (jobServices || []).find((s) => {
      const id = typeof s === "object" ? s.id : s;
      return String(id) === String(serviceId);
    });
    if (typeof jobSvc === "object" && jobSvc?.name) return jobSvc.name;
  }

  return parseServiceStepFromStageName(stage?.name).serviceName;
}

function groupServiceStages(stages, servicesLists, jobServices) {
  const groups = [];
  const indexByKey = new Map();

  for (const stage of stages) {
    const serviceName = resolveStageServiceName(stage, servicesLists, jobServices) || "Other";
    const key = String(stage?.serviceId ?? stage?.service_id ?? serviceName);

    if (!indexByKey.has(key)) {
      indexByKey.set(key, groups.length);
      groups.push({ key, serviceName, stages: [] });
    }
    groups[indexByKey.get(key)].stages.push(stage);
  }

  return groups;
}

function getServiceStageDisplayName(stage, showServiceHeading) {
  if (!showServiceHeading) return stage?.name;
  const parsed = parseServiceStepFromStageName(stage?.name);
  return parsed.stepName || stage?.name;
}

/** Resolve expertise for a stage from stage fields or the service step definition. */
function resolveStageExpertiseId(stage, servicesLists = []) {
  const direct = stage?.expertiseId ?? stage?.expertise_id;
  if (direct != null && direct !== "") return direct;

  const serviceId = stage?.serviceId ?? stage?.service_id;
  const parsed = parseServiceStepFromStageName(stage?.name);
  const stepName = parsed.stepName || stage?.name || "";

  for (const list of servicesLists) {
    const svc = (list || []).find((s) => {
      if (serviceId != null && String(s.id) === String(serviceId)) return true;
      if (parsed.serviceName && s.name === parsed.serviceName) return true;
      return false;
    });
    if (!svc) continue;
    const steps = svc.steps || svc.default_steps || [];
    const match = steps.find((st, idx) => {
      if (stage?.stepIndex != null && Number(stage.stepIndex) === idx) return true;
      const n = st.name || st.step_name;
      return n && String(n).toLowerCase() === String(stepName).toLowerCase();
    });
    if (match) {
      const eid = match.expertise_id ?? match.expertiseId ?? null;
      if (eid != null && eid !== "") return eid;
      return null;
    }
  }
  return null;
}

// Pre-job stage patterns
const PRE_JOB_PATTERNS = ['RECEIVED', 'INSPECTION', 'CHECK-IN', 'CHECKIN'];
// Post-job stage patterns (recheck/reimage)
const RECHECK_PATTERNS = ['READY FOR PICKUP', 'PICKUP', 'PAYMENT', 'DELIVERY'];
const REIMAGE_PATTERNS = ['RE-IMAGE', 'REIMAGE'];

// Store owners (tier 6) are not assignable to job steps.
const JOB_STEP_STAFF_DROPDOWN_EXCLUDED_TIER_LEVELS = new Set([6, 11]);

const normaliseStaffTierLevel = (staffRow) => {
  const t = staffRow.tier_level ?? staffRow.tierLevel;
  if (t == null || t === "") return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
};

const filterStaffForJobStepAssignment = (staffArray, currentStaffId) => {
  const tierFiltered = (() => {
    const curNum =
      currentStaffId != null &&
      currentStaffId !== "" &&
      !(typeof currentStaffId === "string" && currentStaffId.startsWith("group_"))
        ? Number(currentStaffId)
        : NaN;
    const keepCurrentId = Number.isInteger(curNum) ? curNum : null;

    return staffArray.filter((s) => {
      const sid = typeof s.id === "string" ? parseInt(s.id, 10) : Number(s.id);
      if (keepCurrentId != null && sid === keepCurrentId) return true;
      const tier = normaliseStaffTierLevel(s);
      if (tier == null) return true;
      return !JOB_STEP_STAFF_DROPDOWN_EXCLUDED_TIER_LEVELS.has(tier);
    });
  })();

  return filterStaffForJobAssignment(tierFiltered, currentStaffId);
};

const normalizeJobPriority = (p) =>
  String(p || "normal").toLowerCase() === "high" ? "high" : "normal";

const normalizeStagesStaffIds = (stages) => {
  if (!Array.isArray(stages)) return stages;
  return stages.map((stage) => {
    if (!stage || typeof stage !== "object") return stage;
    const staffId = stage.staffId ?? stage.staff_id ?? null;
    return { ...stage, staffId: staffId || null };
  });
};

const buildEditedJobFromProp = (jobData, prevPriority) => ({
  ...jobData,
  priority: normalizeJobPriority(jobData?.priority ?? prevPriority),
  stages: normalizeStagesStaffIds(jobData?.stages),
});

const getJobDisplayLabel = (job) =>
  job?.job_id || job?.job_code || job?.human_code || (job?.id != null ? `Job #${job.id}` : "—");

const getJobCustomerName = (job) =>
  job?.customer_name || job?.customers?.name || "—";

/** Jobs that are not finished — priority can be changed */
const isOngoingJobStatus = (status) => {
  const s = (status && String(status).toLowerCase().trim()) || "";
  return s !== "completed";
};

const classifyBillingLine = (item) => {
  const d = (item.description || "").toLowerCase();
  if (d.startsWith("tip:")) return { label: "Tip", color: "#059669" };
  if (d.startsWith("tax:")) return { label: "Tax", color: "#7C3AED" };
  if (d.startsWith("offer applied:")) return { label: "Used", color: "#059669" };
  if (d.startsWith("offer rewarded:")) return { label: "Reward", color: "#D97706" };
  if (d.startsWith("charge:")) return { label: "Fee", color: "#7C2D12" };
  if (d.startsWith("item:") || item.sku_id) return { label: "Item", color: "#2563EB" };
  return { label: "Service", color: "#EA580C" };
};

const JOB_MODAL_SECTION = {
  card: {
    background: "#f3f4f6",
    borderRadius: 8,
    padding: "12px 14px",
    border: "1px solid #E5E7EB",
  },
  title: {
    margin: "0 0 8px 0",
    color: "#2E2E2E",
    fontSize: 16,
    fontWeight: 600,
  },
  inset: {
    padding: 8,
    background: "#ffffff",
    borderRadius: 6,
    border: "1px solid #E5E7EB",
    fontSize: 14,
  },
};

const formatBillingLineDescription = (item, kindLabel) => {
  const raw = (item.description || "").trim();
  if (kindLabel === "Item") {
    const m = raw.match(/^Item:\s*(.+?)\s*\(([^)]*)\)\s*$/i);
    if (m) {
      const sku = (m[2] || "").trim();
      const name = m[1].trim();
      return sku ? `${name} (SKU ${sku})` : name;
    }
  }
  if (kindLabel === "Tax") {
    const stripped = raw.replace(/^Tax:\s*/i, "").trim();
    const m = stripped.match(/^(.+?)\s*\((\d+(?:\.\d+)?)%\)\s*$/);
    return m ? m[1].trim() : stripped;
  }
  if (kindLabel === "Fee") {
    let t = raw.replace(/^charge:\s*/i, "").trim() || "—";
    if (item.is_upsell) t += " [Upsell]";
    return t;
  }
  let t = raw || "—";
  if (kindLabel === "Service" && item.is_upsell) t += " [Upsell]";
  return t;
};

const formatBillingTaxCell = (item, kindLabel) => {
  const d = (item.description || "").trim();
  if (kindLabel === "Tax") {
    const stripped = d.replace(/^Tax:\s*/i, "").trim();
    const m = stripped.match(/^(.+?)\s*\((\d+(?:\.\d+)?)%\)\s*$/);
    if (m) return `${m[1].trim()} @ ${m[2]}%`;
    return stripped || "—";
  }
  const tr = parseFloat(item.tax_rate) || 0;
  return tr > 0 ? `${tr}%` : "—";
};

// Identify stage type: prefer stageType / step_type, then name (job-level only).
// Service work stages are named "Service — Step" and must not be reclassified by step name
// (e.g. Work step "Received" / "Inspection" under a service).
const identifyStageType = (stageOrName) => {
  const stage =
    typeof stageOrName === "object" && stageOrName !== null
      ? stageOrName
      : { name: stageOrName };
  const stageName = stage.name || "";

  const explicit = stage.stageType || stage.stage_type || stage.step_type || stage.stepType;
  if (explicit) {
    const norm = String(explicit).toLowerCase().replace(/-/g, "_");
    if (norm === "pre_job") return STAGE_TYPES.PRE_JOB;
    if (norm === "driver_to_workshop") return STAGE_TYPES.DRIVER_TO_WORKSHOP;
    if (norm === "driver_to_parking") return STAGE_TYPES.DRIVER_TO_PARKING;
    if (norm === "reimage") return STAGE_TYPES.REIMAGE;
    if (norm === "recheck") return STAGE_TYPES.RECHECK;
    if (norm === "service" || norm === "work") return STAGE_TYPES.SERVICE;
  }

  const driverType = identifyDriverStageType(stageName);
  if (driverType) return driverType;

  // "ServiceName — StepName" is always a service work stage
  if (parseServiceStepFromStageName(stageName).serviceName) {
    return STAGE_TYPES.SERVICE;
  }

  const upper = stageName.toUpperCase();
  if (PRE_JOB_PATTERNS.some((p) => upper.includes(p))) return STAGE_TYPES.PRE_JOB;
  if (REIMAGE_PATTERNS.some((p) => upper.includes(p))) return STAGE_TYPES.REIMAGE;
  if (RECHECK_PATTERNS.some((p) => upper.includes(p))) return STAGE_TYPES.RECHECK;
  return STAGE_TYPES.SERVICE;
};

const isJobLevelPreJobStage = (stage) => identifyStageType(stage) === STAGE_TYPES.PRE_JOB;
const isJobLevelRecheckStage = (stage) => identifyStageType(stage) === STAGE_TYPES.RECHECK;
const isJobLevelReimageStage = (stage) => identifyStageType(stage) === STAGE_TYPES.REIMAGE;
const isServiceWorkStage = (stage) => identifyStageType(stage) === STAGE_TYPES.SERVICE;

/** Keep only Work-typed service steps (exclude pre-job/recheck/reimage step_type). */
const isServiceWorkStepDef = (step) => {
  const t = String(step?.step_type || step?.stepType || "work")
    .toLowerCase()
    .replace(/_/g, "-");
  return t === "work" || t === "";
};

const stageMatchesServiceStep = (stage, service, step, stepIdx) => {
  if (!stage || !service) return false;
  const stepName = step.name || step.step_name || "";
  const fullName = `${service.name} — ${stepName}`;
  if ((stage.name || "") === fullName) return true;
  if (stage.serviceId != null && String(stage.serviceId) === String(service.id)) {
    if (stage.stepIndex === stepIdx) return true;
    const parsed = parseServiceStepFromStageName(stage.name);
    if (parsed.stepName && parsed.stepName.toLowerCase() === String(stepName).toLowerCase()) {
      return true;
    }
  }
  return false;
};

/** Insert any missing Work steps from service definitions into stages (for older jobs). */
const mergeMissingServiceWorkStages = (stages, jobServices) => {
  if (!Array.isArray(jobServices) || jobServices.length === 0) {
    return Array.isArray(stages) ? stages : [];
  }
  const existing = Array.isArray(stages) ? [...stages] : [];
  const missing = [];

  for (const service of jobServices) {
    const steps = (service.steps || service.default_steps || []).filter(isServiceWorkStepDef);
    steps.forEach((step, idx) => {
      if (existing.some((s) => stageMatchesServiceStep(s, service, step, idx))) return;
      const stepName = step.name || step.step_name || `Step ${idx + 1}`;
      missing.push({
        name: `${service.name} — ${stepName}`,
        status: "Waiting",
        staffId: null,
        serviceId: service.id,
        stepIndex: idx,
        expertiseId: step.expertise_id || null,
        stageType: STAGE_TYPES.SERVICE,
      });
    });
  }

  if (missing.length === 0) return existing;

  let insertAt = existing.length;
  for (let i = 0; i < existing.length; i++) {
    const t = identifyStageType(existing[i]);
    if (
      t === STAGE_TYPES.DRIVER_TO_PARKING ||
      t === STAGE_TYPES.RECHECK ||
      t === STAGE_TYPES.REIMAGE
    ) {
      insertAt = i;
      break;
    }
  }
  existing.splice(insertAt, 0, ...missing);
  return existing;
};

const getJobTimerStartTime = (job) => {
  if (!job) return null;
  if (job.details?.job_start_time) return job.details.job_start_time;
  if (job.details && typeof job.details === "string") {
    try {
      const parsedDetails = JSON.parse(job.details);
      if (parsedDetails.job_start_time) return parsedDetails.job_start_time;
    } catch {
      /* ignore */
    }
  }
  let earliestStepTime = null;
  if (job.stages && Array.isArray(job.stages)) {
    job.stages.forEach((stage) => {
      if (stage.started_at) {
        const stepTime = new Date(stage.started_at);
        if (!earliestStepTime || stepTime < earliestStepTime) earliestStepTime = stepTime;
      }
    });
  }
  if (earliestStepTime) return earliestStepTime.toISOString();
  const statusNorm = String(job.status || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "_");
  const hasStarted = statusNorm === "in_progress" || statusNorm === "waiting";
  if (hasStarted && job.updated_at) return job.updated_at;
  return job.created_at || null;
};

export default function JobDetailsModal({
  job,
  onClose,
  staff,
  onJobUpdate,
  onJobUpdated,
  overlayZIndex = 1000,
  /** UUID of job_delays row to highlight (from notification deep link). */
  highlightDelayRequestId = null,
  /** Called after approve/deny so parent can refresh pending counts. */
  onDelayReviewed,
}) {
  const { formatMoney, getCurrSym } = useCompanyLocale();
  const { user } = useAuth();
  const isMobile = useIsMobile();
  const userTier = Number(user?.tierLevel ?? user?.tier_level ?? 0);
  const isTier7ReadOnly = userTier === 7;
  const canReviewDelayApprovals = [1, 2, 3, 11].includes(userTier);

  const [delayReviewNotes, setDelayReviewNotes] = useState({});
  const [delayReviewBusy, setDelayReviewBusy] = useState(null);
  const consumedHighlightRef = useRef(false);
  const servicesLoadedKeyRef = useRef(null);

  const [isEditing, setIsEditing] = useState(false);
  const [editedJob, setEditedJob] = useState(job);
  const [saving, setSaving] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [services, setServices] = useState([]);
  const [allServices, setAllServices] = useState([]);
  const [groups, setGroups] = useState(new Map());
  const [groupsList, setGroupsList] = useState([]);
  const [staffList, setStaffList] = useState(staff || []);
  const [locationAssignedStaffIds, setLocationAssignedStaffIds] = useState(new Set());
  const [loadingData, setLoadingData] = useState(true);
  const [showAddService, setShowAddService] = useState(false);
  const [selectedNewService, setSelectedNewService] = useState(null);
  const [addServiceChargeForm, setAddServiceChargeForm] = useState({
    price: "",
    taxTypeId: "",
    isUpsell: true,
    belowBasePriceReason: "",
  });
  const [pendingServiceCharges, setPendingServiceCharges] = useState([]);
  const [taxRates, setTaxRates] = useState([]);
  const [loadingTaxRates, setLoadingTaxRates] = useState(false);

  // Payment/Billing states
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [billingData, setBillingData] = useState(null);
  const [loadingBilling, setLoadingBilling] = useState(false);
  const [isEditingPayment, setIsEditingPayment] = useState(false);
  const [newExpense, setNewExpense] = useState({ name: '', amount: '' });
  const [newPayment, setNewPayment] = useState({ method: 'cash', amount: '' });
  const [savingPayment, setSavingPayment] = useState(false);

  // Add billing modal for jobs without billing
  const [showAddBillingModal, setShowAddBillingModal] = useState(false);
  const [servicesWithPrices, setServicesWithPrices] = useState([]);

  // Refund states
  const [showRefundModal, setShowRefundModal] = useState(false);
  const [refundBillingInfo, setRefundBillingInfo] = useState(null);
  const [loadingRefundInfo, setLoadingRefundInfo] = useState(false);
  const [refundAmount, setRefundAmount] = useState('');
  const [refundReason, setRefundReason] = useState('');
  const [refundMethod, setRefundMethod] = useState('cash');
  const [processingRefund, setProcessingRefund] = useState(false);
  const [sendingInvoiceEmail, setSendingInvoiceEmail] = useState(false);
  const [sendingRefundEmail, setSendingRefundEmail] = useState(false);
  const [resolvedCustomerEmail, setResolvedCustomerEmail] = useState(null);
  const [showJobCard, setShowJobCard] = useState(false);
  const [jobCardData, setJobCardData] = useState(null);
  const [loadingJobCard, setLoadingJobCard] = useState(false);

  // Grant offer to customer (tier1/tier1a)
  const [showGrantOfferModal, setShowGrantOfferModal] = useState(false);
  const [grantOfferList, setGrantOfferList] = useState([]);
  const [selectedGrantOfferId, setSelectedGrantOfferId] = useState("");
  const [grantOfferQuantity, setGrantOfferQuantity] = useState(1);
  const [loadingGrantOffers, setLoadingGrantOffers] = useState(false);
  const [grantingOffer, setGrantingOffer] = useState(false);
  const [offersSectionNonce, setOffersSectionNonce] = useState(0);

  // Original Job Details states
  const [showOriginalJobModal, setShowOriginalJobModal] = useState(false);
  const [originalJob, setOriginalJob] = useState(null);
  const [loadingOriginalJob, setLoadingOriginalJob] = useState(false);

  // Confirmation Modal State
  const [confirmation, setConfirmation] = useState({
    isOpen: false,
    title: "",
    message: "",
    confirmLabel: "Confirm",
    cancelLabel: "Cancel",
    onConfirm: () => { },
    isLeading: false // optional
  });

  // Media section state
  const [isMediaSectionExpanded, setIsMediaSectionExpanded] = useState(true);

  // Categorize stages into pre-job, driver, service, recheck, and reimage
  const categorizedStages = useMemo(() => {
    const stages = editedJob.stages || [];
    const preJob = [];
    const driverToWorkshop = [];
    const serviceStages = [];
    const driverToParking = [];
    const recheck = [];
    const reimage = [];

    stages.forEach((stage, index) => {
      const stageWithIndex = { ...stage, originalIndex: index };
      const type = identifyStageType(stage);

      switch (type) {
        case STAGE_TYPES.PRE_JOB:
          preJob.push(stageWithIndex);
          break;
        case STAGE_TYPES.DRIVER_TO_WORKSHOP:
          driverToWorkshop.push(stageWithIndex);
          break;
        case STAGE_TYPES.DRIVER_TO_PARKING:
          driverToParking.push(stageWithIndex);
          break;
        case STAGE_TYPES.REIMAGE:
          reimage.push(stageWithIndex);
          break;
        case STAGE_TYPES.RECHECK:
          recheck.push(stageWithIndex);
          break;
        default:
          serviceStages.push(stageWithIndex);
      }
    });

    return { preJob, driverToWorkshop, serviceStages, driverToParking, recheck, reimage };
  }, [editedJob.stages]);

  // Reset edit state when a different job is opened
  useEffect(() => {
    setIsEditing(false);
    setEditedJob(buildEditedJobFromProp(job));
  }, [job?.id]);

  // Sync editedJob from server refreshes — skip while editing so poll/save refresh
  // does not wipe in-progress staff assignments (e.g. assigning previously unassigned steps)
  useEffect(() => {
    if (isEditing) return;
    setEditedJob((prev) => buildEditedJobFromProp(job, prev?.priority));
  }, [job, isEditing]);

  useEffect(() => {
    servicesLoadedKeyRef.current = null;
    setServices([]);
    setLoadingData(false);
  }, [job?.id]);

  useEffect(() => {
    const locationId = job?.location_id;
    if (!locationId) {
      setLocationAssignedStaffIds(new Set());
      return;
    }
    let cancelled = false;
    fetchLocationAssignedStaffIds(locationId).then((ids) => {
      if (!cancelled) setLocationAssignedStaffIds(ids);
    });
    return () => {
      cancelled = true;
    };
  }, [job?.location_id]);

  // Fetch billing data when job changes (for invoice download button visibility)
  useEffect(() => {
    const loadBillingData = async () => {
      if (!job?.id) return;

      try {
        const response = await jobBillingAPI.getJobBilling(job.id);
        if (response.success && response.hasBilling) {
          setBillingData(response.invoice);
        } else {
          setBillingData(null);
        }
      } catch (err) {
        console.error("Error loading billing data:", err);
      }
    };

    loadBillingData();
  }, [job?.id]);

  // Resolve customer email for send-invoice actions (getJobById historically omitted it)
  useEffect(() => {
    let cancelled = false;
    const inlineEmail = getJobCustomerEmail(job);
    if (inlineEmail) {
      setResolvedCustomerEmail(inlineEmail);
      return undefined;
    }
    if (!job?.customer_id) {
      setResolvedCustomerEmail(null);
      return undefined;
    }

    (async () => {
      try {
        const response = await customersAPI.getById(job.customer_id);
        const customer = response?.data || response?.customer || response;
        const email = customer?.email || null;
        if (!cancelled) setResolvedCustomerEmail(email);
      } catch (err) {
        console.error("Error resolving customer email:", err);
        if (!cancelled) setResolvedCustomerEmail(null);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [job?.id, job?.customer_id, job?.customer_email, job?.customers?.email, job?.customer?.email]);

  // Fetch services by IDs — skeleton only on first load; silent refresh keeps existing labels
  useEffect(() => {
    let cancelled = false;

    const fetchServices = async () => {
      if (!job || !job.services || job.services.length === 0) {
        servicesLoadedKeyRef.current = null;
        setServices([]);
        setLoadingData(false);
        return;
      }

      const serviceIds = job.services
        .map(s => (typeof s === 'object' && s !== null && s.id) ? s.id : s)
        .filter(id => id != null);

      if (serviceIds.length === 0) {
        servicesLoadedKeyRef.current = null;
        setServices([]);
        setLoadingData(false);
        return;
      }

      const loadKey = `${job.id}:${serviceIds.slice().sort().join(",")}`;
      if (servicesLoadedKeyRef.current === loadKey) {
        return;
      }

      if (!services.length) {
        setLoadingData(true);
      }

      try {
        const response = await tier1ServicesAPI.getAll({ active_only: false });
        if (cancelled) return;
        const allServicesData = response.services || response.data || [];
        setAllServices(allServicesData);

        const jobServices = allServicesData.filter(service =>
          serviceIds.includes(service.id)
        );

        setServices(jobServices);
        servicesLoadedKeyRef.current = loadKey;
      } catch (err) {
        console.error("Error fetching services:", err);
        if (!cancelled) setServices([]);
      } finally {
        if (!cancelled) setLoadingData(false);
      }
    };

    fetchServices();
    return () => {
      cancelled = true;
    };
  }, [job]);

  // Older jobs may omit Work steps named Received/Inspection from stages
  // (create-flow used to filter by name). Merge them so Job Details can show/assign.
  // Also backfill expertiseId from service definitions when missing on stages.
  useEffect(() => {
    if (!services.length) return;
    setEditedJob((prev) => {
      const merged = mergeMissingServiceWorkStages(prev.stages, services);
      let changed = merged.length !== (prev.stages || []).length;
      const withExpertise = merged.map((stage) => {
        if (!stage || identifyStageType(stage) !== STAGE_TYPES.SERVICE) return stage;
        if (stage.expertiseId != null && stage.expertiseId !== "") return stage;
        const resolved = resolveStageExpertiseId(stage, [services, allServices]);
        if (resolved == null) return stage;
        changed = true;
        return { ...stage, expertiseId: resolved };
      });
      if (!changed) return prev;
      return { ...prev, stages: withExpertise };
    });
  }, [services, allServices, job?.stages]);

  // Fetch all services and groups on mount
  useEffect(() => {
    const fetchAllData = async () => {
      try {
        const response = await tier1ServicesAPI.getAll({ active_only: true });
        const allServicesData = response.services || response.data || [];
        setAllServices(allServicesData);

        const token = localStorage.getItem('accessToken');
        if (token) {
          try {
            const groupsResponse = await axios.get(getApiUrl('staff-groups'), {
              headers: { Authorization: `Bearer ${token}` }
            });
            if (groupsResponse.data.success) {
              setGroupsList(groupsResponse.data.groups || []);
            }
          } catch (err) {
            console.error("Error fetching groups:", err);
          }
        }

        if (staff && staff.length > 0) {
          setStaffList(staff);
        } else {
          try {
            const staffResponse = await staffAPI.getAll();
            const staffData = staffResponse?.data ?? staffResponse;
            if (Array.isArray(staffData)) {
              setStaffList(staffData);
            }
          } catch (staffErr) {
            console.error("Error fetching staff:", staffErr);
          }
        }
      } catch (err) {
        console.error("Error fetching data:", err);
      }
    };

    fetchAllData();
  }, [staff]);

  // Tax rates for add-service charge panel (tier 1 / 1A / 2 / 3)
  useEffect(() => {
    if (!showAddService) return;
    let cancelled = false;
    setLoadingTaxRates(true);
    const token = localStorage.getItem("accessToken");
    axios
      .get(getApiUrl("tax-rates?include_inactive=true"), {
        headers: { Authorization: `Bearer ${token}` },
      })
      .then((res) => {
        if (cancelled) return;
        const rows = res.data?.tax_rates || res.data?.data || res.data || [];
        setTaxRates(Array.isArray(rows) ? rows : []);
      })
      .catch((err) => {
        console.error("Error fetching tax rates:", err);
        if (!cancelled) setTaxRates([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingTaxRates(false);
      });
    return () => {
      cancelled = true;
    };
  }, [showAddService]);

  // Fetch group names from stages
  useEffect(() => {
    const fetchGroupNames = async () => {
      if (!job || !job.stages || job.stages.length === 0) return;

      const groupIds = new Set();
      job.stages.forEach(stage => {
        if (stage.staffId && typeof stage.staffId === 'string' && stage.staffId.startsWith('group_')) {
          groupIds.add(stage.staffId.replace('group_', ''));
        }
      });

      if (groupIds.size === 0) return;

      const token = localStorage.getItem('accessToken');

      setGroups(prevGroups => {
        const groupMap = new Map(prevGroups);

        (async () => {
          for (const groupId of groupIds) {
            if (groupMap.has(groupId)) continue;

            try {
              const response = await axios.get(getApiUrl(`staff-groups/${groupId}`), {
                headers: { Authorization: `Bearer ${token}` }
              });
              if (response.data.success && response.data.group) {
                groupMap.set(groupId, response.data.group.name);
                setGroups(new Map(groupMap));
              }
            } catch {
              console.warn(`Group ${groupId} not found`);
            }
          }
        })();

        return prevGroups;
      });
    };

    fetchGroupNames();
  }, [job]);

  const getGroupByStaffId = useCallback((staffId) => {
    if (!staffId || typeof staffId !== "string" || !staffId.startsWith("group_")) return null;
    const groupId = staffId.replace("group_", "");
    return groupsList.find((g) => String(g.id) === groupId) || null;
  }, [groupsList]);

  const resolveStaffMemberName = useCallback((memberId) => {
    return resolveStaffNameFromList(memberId, staffList);
  }, [staffList]);

  const getGroupMemberNames = useCallback((staffId) => {
    const group = getGroupByStaffId(staffId);
    if (!group) return [];

    if (Array.isArray(group.memberIds) && group.memberIds.length > 0) {
      return group.memberIds
        .map((id) => resolveStaffMemberName(id))
        .filter(Boolean);
    }

    if (Array.isArray(group.members)) {
      return group.members
        .map((member) => {
          const embedded = member?.staff;
          if (embedded) {
            const fn = (embedded.first_name || "").trim();
            const ln = (embedded.last_name || "").trim();
            const full = [fn, ln].filter(Boolean).join(" ");
            if (full) return full;
          }
          return resolveStaffMemberName(member?.staff_id ?? member?.id);
        })
        .filter(Boolean);
    }

    return [];
  }, [getGroupByStaffId, resolveStaffMemberName]);

  // Get staff or group name
  const getStaffOrGroupName = useCallback((staffId) => {
    if (!staffId) return null;

    if (typeof staffId === "string" && staffId.startsWith("group_")) {
      const groupId = staffId.replace("group_", "");
      const cachedName = groups.get(groupId);
      const group = getGroupByStaffId(staffId);
      const name = group?.name || cachedName;
      return name ? `Group: ${name}` : null;
    }

    return resolveStaffNameFromList(staffId, staffList);
  }, [getGroupByStaffId, groups, staffList]);

  const renderStageAssigneeLabel = useCallback((staffId, { compact = false } = {}) => {
    const hasId = staffId != null && staffId !== "";
    if (!hasId) return "Unassigned";

    const isGroup = typeof staffId === "string" && staffId.startsWith("group_");
    const label = getStaffOrGroupName(staffId);
    const members = isGroup ? getGroupMemberNames(staffId) : [];

    if (!label) {
      if (isGroup) return "Loading group...";
      return `Staff #${staffId}`;
    }

    if (isGroup && members.length > 0) {
      return (
        <span style={{ display: "inline-flex", flexDirection: "column", gap: 2 }}>
          <span>{label}</span>
          <span style={{ fontSize: compact ? 10 : 11, color: "#6B7280", lineHeight: 1.4 }}>
            {members.join(" · ")}
          </span>
        </span>
      );
    }

    return label;
  }, [getGroupMemberNames, getStaffOrGroupName]);

  const locationScopedStaffList = useMemo(
    () =>
      filterStaffListByJobLocation(
        staffList,
        job?.location_id,
        locationAssignedStaffIds
      ),
    [staffList, job?.location_id, locationAssignedStaffIds]
  );

  const locationScopedGroupsList = useMemo(
    () =>
      filterGroupsByJobLocation(
        groupsList,
        staffList,
        job?.location_id,
        locationAssignedStaffIds
      ),
    [groupsList, staffList, job?.location_id, locationAssignedStaffIds]
  );

  // Get staff filtered by expertise
  const getStaffForExpertise = useCallback((expertiseId) => {
    if (!expertiseId) return locationScopedStaffList;

    return locationScopedStaffList.filter(s => {
      if (!s.expertise_tags || !Array.isArray(s.expertise_tags)) return false;
      return s.expertise_tags.some(tag => {
        const tagStr = String(tag).trim();
        const expertiseStr = String(expertiseId).trim();
        return tagStr === expertiseStr;
      });
    });
  }, [locationScopedStaffList]);

  // Get groups filtered by expertise
  const getGroupsForExpertise = useCallback((expertiseId) => {
    if (!expertiseId) return locationScopedGroupsList;

    return locationScopedGroupsList.filter(group => {
      const groupExpertiseId = group.expertiseId || group.expertise_id;
      if (!groupExpertiseId) return false;
      return String(groupExpertiseId).trim() === String(expertiseId).trim();
    });
  }, [locationScopedGroupsList]);

  const jobBufferMinutes = useMemo(() => {
    let buf = Number(job?.summary?.buffer_time_minutes);
    if (Number.isFinite(buf) && buf > 0) return buf;
    try {
      const d = typeof job?.details === "string" ? JSON.parse(job.details) : job?.details;
      buf = Number(d?.buffer_time_minutes);
      if (Number.isFinite(buf) && buf > 0) return buf;
    } catch { /* ignore */ }
    return 0;
  }, [job]);

  const formatDuration = (minutes) => {
    if (!minutes || minutes <= 0) return "-";
    const hrs = Math.floor(minutes / 60);
    const mins = minutes % 60;
    return hrs > 0 ? `${hrs}h ${mins}m` : `${mins}m`;
  };

  const [creationToStartMinutes, setCreationToStartMinutes] = useState(null);
  useEffect(() => {
    const tick = () => setCreationToStartMinutes(getCreationToStartMinutes(job));
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [job?.id, job?.status, job?.details, job?.created_at]);

  // Fetch billing data for the job
  const fetchBillingData = async () => {
    if (!job || !job.id) return;

    setLoadingBilling(true);
    try {
      const response = await jobBillingAPI.getJobBilling(job.id);
      if (response.success && response.hasBilling) {
        setBillingData(response.invoice);
      } else {
        setBillingData(null);
      }
      setOffersSectionNonce((n) => n + 1);
    } catch (err) {
      console.error("Error fetching billing data:", err);
      setBillingData(null);
      setOffersSectionNonce((n) => n + 1);
    } finally {
      setLoadingBilling(false);
    }
  };

  // Fetch original job details for reimage jobs
  const fetchOriginalJobDetails = async () => {
    if (!job || !job.parent_job_id) return;

    setLoadingOriginalJob(true);
    try {
      const response = await jobsAPI.getById(job.parent_job_id);
      const originalJobData = response.data || response;
      setOriginalJob(originalJobData);
      setShowOriginalJobModal(true);
    } catch (err) {
      console.error("Error fetching original job:", err);
      showError("Error", "Failed to load original job details");
    } finally {
      setLoadingOriginalJob(false);
    }
  };

  // Open payment modal
  const handleOpenPaymentModal = async () => {
    setShowPaymentModal(true);
    await fetchBillingData();
  };

  // Open add billing modal for jobs without billing
  const handleOpenAddBillingModal = async () => {
    // Fetch services with prices for the billing modal
    try {
      const response = await tier1ServicesAPI.getAll({ active_only: false });
      const allServicesData = response.services || response.data || [];

      // Get job's service IDs
      const jobServiceIds = (job.services || []).map(s =>
        typeof s === 'object' ? s.id : s
      );

      // Filter to get only services used in this job
      const jobServicesWithPrices = allServicesData.filter(s =>
        jobServiceIds.includes(s.id)
      );

      setServicesWithPrices(jobServicesWithPrices);
      setShowAddBillingModal(true);
    } catch (err) {
      console.error("Error fetching services for billing:", err);
      showError("Error", "Failed to load services. Please try again.");
    }
  };

  // Handle adding billing for existing job
  const handleAddBillingForJob = async (billingData) => {
    if (!job || !job.id) return;

    setSavingPayment(true);
    try {
      await jobBillingAPI.createBilling({
        job_id: job.id,
        location_id: job.location_id || null,
        customer_id: job.customer_id || null,
        billing_data: billingData
      });

      setShowAddBillingModal(false);
      // Refresh billing data to show the newly created billing
      await fetchBillingData();
      showSuccess("Success", "Payment details added successfully!");
    } catch (err) {
      console.error("Error adding billing:", err);
      showError("Error", "Failed to add payment details: " + (err.response?.data?.message || err.message));
    } finally {
      setSavingPayment(false);
    }
  };

  // Add new expense to billing
  const handleAddExpense = async () => {
    if (!newExpense.name || !newExpense.amount || !billingData) return;

    setSavingPayment(true);
    try {
      const token = localStorage.getItem('accessToken');
      // Add expense as invoice item via job-billing route (no tier prefix needed)
      await axios.post(`${API_BASE}/job-billing/invoice/${billingData.id}/items`, {
        description: newExpense.name,
        qty: 1,
        unit_price: parseFloat(newExpense.amount),
        tax_rate: 0,
        line_total: parseFloat(newExpense.amount)
      }, {
        headers: { Authorization: `Bearer ${token}` }
      });

      // Refresh billing data
      await fetchBillingData();
      setNewExpense({ name: '', amount: '' });
    } catch (err) {
      console.error("Error adding expense:", err);
      showError("Error", "Failed to add expense: " + (err.response?.data?.message || err.message));
    } finally {
      setSavingPayment(false);
    }
  };

  // Add new payment
  const handleAddPayment = async () => {
    if (!newPayment.amount || parseFloat(newPayment.amount) <= 0 || !billingData) return;

    const paymentAmount = parseFloat(newPayment.amount);
    if (paymentAmount > billingData.balanceDue) {
      showError("Invalid Amount", `Payment amount exceeds balance due (${formatMoney(billingData.balanceDue)})`);
      return;
    }

    setSavingPayment(true);
    try {
      const response = await jobBillingAPI.completePayment(job.id, {
        payment_method: newPayment.method,
        amount: paymentAmount
      });

      if (response.success) {
        // Refresh billing data
        await fetchBillingData();
        setNewPayment({ method: 'cash', amount: '' });
        showSuccess("Success", response.message);
      }
    } catch (err) {
      console.error("Error adding payment:", err);
      showError("Error", "Failed to add payment: " + (err.response?.data?.message || err.message));
    } finally {
      setSavingPayment(false);
    }
  };

  // Open refund modal and fetch billing info
  const handleOpenRefundModal = async () => {
    if (!job || !job.id) return;

    if (isJobRefundLocked(job)) {
      showError("Refund Error", 'This job has already been refunded or cancelled');
      return;
    }

    setLoadingRefundInfo(true);
    setShowRefundModal(true);

    try {
      const response = await refundsAPI.getJobBillingForRefund(job.id);
      if (response.success) {
        setRefundBillingInfo(response);
        const totalPaid = parseFloat(response.billing?.total_paid || 0);
        const totalRefunded = parseFloat(response.billing?.total_refunded || 0);
        const refundableAmount = parseFloat(response.billing?.refundable_amount || 0);

        if (refundableAmount <= 0 && totalPaid === 0 && totalRefunded === 0) {
          setRefundAmount('0');
        } else if (refundableAmount > 0) {
          setRefundAmount(refundableAmount.toString());
        } else {
          showError("Refund Error", 'This job has already been fully refunded or has no refundable amount');
          setShowRefundModal(false);
          return;
        }
      } else {
        setRefundBillingInfo(null);
      }
    } catch (err) {
      console.error("Error fetching refund billing info:", err);
      setRefundBillingInfo(null);
    } finally {
      setLoadingRefundInfo(false);
    }
  };

  // Process refund
  const handleProcessRefund = async () => {
    const isZeroAdvanceCancellation = isZeroAdvanceCancellationFlow(refundBillingInfo);
    const amount = isZeroAdvanceCancellation ? 0 : parseFloat(refundAmount);
    const maxRefundable = parseFloat(refundBillingInfo?.billing?.refundable_amount || 0);

    if (!isZeroAdvanceCancellation && (!refundAmount || Number.isNaN(amount) || amount <= 0)) {
      showError("Invalid Amount", "Please enter a valid refund amount");
      return;
    }

    if (!isZeroAdvanceCancellation && amount > maxRefundable) {
      showError("Invalid Amount", `Refund amount (${formatMoney(amount)}) exceeds refundable amount (${formatMoney(maxRefundable)})`);
      return;
    }

    if (!refundReason.trim()) {
      showError(
        "Validation Error",
        isZeroAdvanceCancellation
          ? "Please provide a reason for cancellation"
          : "Please provide a reason for the refund"
      );
      return;
    }

    setConfirmation({
      isOpen: true,
      title: isZeroAdvanceCancellation ? "Confirm Cancellation" : "Confirm Refund",
      message: isZeroAdvanceCancellation
        ? "This job has no advance payment. Are you sure you want to cancel this job?"
        : `Are you sure you want to process a refund of ${formatMoney(amount)}?`,
      confirmLabel: isZeroAdvanceCancellation ? "Cancel Job" : "Process Refund",
      cancelLabel: "Back",
      onConfirm: async () => {
        setProcessingRefund(true);
        try {
          const response = await refundsAPI.processRefund(job.id, {
            refund_amount: amount,
            refund_reason: refundReason.trim(),
            refund_method: refundMethod
          });

          if (response.success) {
            showSuccess(
              "Success",
              isZeroAdvanceCancellation ? "Job cancelled successfully!" : "Refund processed successfully!"
            );
            setShowRefundModal(false);
            setRefundAmount('');
            setRefundReason('');
            setRefundMethod('cash');

            // Refresh job data
            if (onJobUpdated) {
              await onJobUpdated(job.id);
            } else if (onJobUpdate) {
              await onJobUpdate();
            }
          }
        } catch (err) {
          console.error("Error processing refund:", err);
          showError("Error", "Failed to process refund: " + (err.response?.data?.message || err.message));
        } finally {
          setProcessingRefund(false);
          setConfirmation(prev => ({ ...prev, isOpen: false }));
        }
      }
    });
  };

  // Grant offer to customer (tier 1, 1A, 2, 3, 4 can reward offers)
  const isTier1To4 = typeof window !== "undefined" && (
    window.location.pathname.includes("/tier1/") ||
    window.location.pathname.includes("/tier1a/") ||
    window.location.pathname.includes("/tier2/") ||
    window.location.pathname.includes("/tier3/") ||
    window.location.pathname.includes("/tier4/")
  );
  const handleOpenGrantOfferModal = async () => {
    if (!job?.customer_id) return;
    setShowGrantOfferModal(true);
    setSelectedGrantOfferId("");
    setGrantOfferQuantity(1);
    setLoadingGrantOffers(true);
    try {
      const token = localStorage.getItem("accessToken");
      const res = await axios.get(getApiUrl("offers"), {
        headers: { Authorization: `Bearer ${token}` },
        params: { active_only: "true" }
      });
      if (res.data?.success && Array.isArray(res.data.offers)) {
        setGrantOfferList(res.data.offers);
      } else {
        setGrantOfferList([]);
      }
    } catch (err) {
      console.error("Error fetching offers:", err);
      setGrantOfferList([]);
    } finally {
      setLoadingGrantOffers(false);
    }
  };
  const handleGrantOfferToCustomer = async () => {
    if (!selectedGrantOfferId || !job?.customer_id) return;
    setGrantingOffer(true);
    try {
      const token = localStorage.getItem("accessToken");
      const res = await axios.post(
        getApiUrl("offers/grant"),
        {
          customer_id: job.customer_id,
          offer_id: selectedGrantOfferId,
          earned_from_job_id: job.id,
          quantity: Math.max(1, parseInt(grantOfferQuantity, 10) || 1)
        },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      if (res.data?.success) {
        showSuccess("Offer granted", "Customer can use this offer on their next visit.");
        setShowGrantOfferModal(false);
        setOffersSectionNonce((n) => n + 1);
      }
    } catch (err) {
      showError("Failed", err.response?.data?.message || "Could not grant offer.");
    } finally {
      setGrantingOffer(false);
    }
  };

  // Download invoice PDF
  const handleDownloadInvoicePdf = async () => {
    if (!job || !job.id) return;

    try {
      const token = localStorage.getItem('accessToken');
      const response = await axios.get(`${API_BASE}/invoice-pdf/job/${job.id}`, {
        headers: { Authorization: `Bearer ${token}` },
        responseType: 'blob'
      });

      // Create blob and download
      const blob = new Blob([response.data], { type: 'application/pdf' });
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;

      const invoiceNumber =
        billingData?.invoice_number ||
        (billingData?.id != null ? `INV-${String(billingData.id).padStart(6, "0")}` : null) ||
        `PF-${String(job.job_code || job.id).replace(/[^\w-]+/g, "-")}`;
      const safeName = String(invoiceNumber).replace(/[^\w.-]+/g, "_");
      link.setAttribute("download", `${safeName}.pdf`);

      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(url);

      showSuccess(
        "Success",
        billingData ? "Invoice PDF downloaded" : "Proforma PDF downloaded — add billing for final invoice with payments & offers"
      );
    } catch (err) {
      console.error("Error downloading invoice PDF:", err);
      showError("Error", err.response?.data?.message || "Failed to download invoice PDF");
    }
  };

  // Download refund receipt PDF
  const handleDownloadRefundPdf = async () => {
    if (!job || !job.id) return;

    try {
      const token = localStorage.getItem('accessToken');
      const response = await axios.get(`${API_BASE}/invoice-pdf/refund/${job.id}`, {
        headers: { Authorization: `Bearer ${token}` },
        responseType: 'blob'
      });

      // Create blob and download
      const blob = new Blob([response.data], { type: 'application/pdf' });
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;

      const refundNumber = `REF-${String(job.id).padStart(6, '0')}`;
      link.setAttribute('download', `${refundNumber}.pdf`);

      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(url);

      showSuccess("Success", "Refund receipt PDF downloaded successfully");
    } catch (err) {
      console.error("Error downloading refund PDF:", err);
      showError("Error", err.response?.data?.message || "Failed to download refund receipt PDF");
    }
  };

  const customerEmail = resolvedCustomerEmail;
  const hasCustomerEmail = !!customerEmail;

  const handleSendInvoiceEmail = async () => {
    if (!job?.id) return;
    if (!hasCustomerEmail) {
      showError("No email", "No customer email on file for this job.");
      return;
    }

    try {
      setSendingInvoiceEmail(true);
      const response = await invoicePdfAPI.sendInvoiceEmail(job.id);
      if (response.success) {
        showSuccess(
          "Invoice sent",
          `Invoice PDF emailed to ${response.to || customerEmail}`
        );
      } else {
        showError("Send failed", response.message || "Failed to send invoice email");
      }
    } catch (err) {
      console.error("Error sending invoice email:", err);
      showError("Send failed", err.response?.data?.message || "Failed to send invoice email");
    } finally {
      setSendingInvoiceEmail(false);
    }
  };

  const buildJobCardFromJob = useCallback((jobSource) => {
    const vehicleStr = String(jobSource?.vehicle || "");
    const modelPart = vehicleStr.split("(")[0]?.trim() || vehicleStr;
    const paren = vehicleStr.match(/\(([^)]+)\)/)?.[1] || "";
    const plate = paren.split(" - ")[0]?.trim() || "";
    const year = paren.split(" - ")[1]?.trim() || "";

    const cardTechnicians = (() => {
      const names = new Set();
      const addName = (n) => {
        const clean = (n || "").trim();
        if (clean && clean !== "Unassigned") names.add(clean);
      };
      (jobSource?.stages || []).forEach((st) => {
        const str = String(st.staffId || "");
        if (str.startsWith("group_")) {
          getGroupMemberNames(st.staffId).forEach(addName);
        } else {
          addName(getStaffOrGroupName(st.staffId));
        }
      });
      return Array.from(names);
    })();

    const serviceNames = (services || [])
      .map((s) => s.name)
      .filter(Boolean);

    return {
      jobId: jobSource?.id || null,
      customerEmail:
        getJobCustomerEmail(jobSource) || resolvedCustomerEmail || customerEmail || null,
      signatureDataUrl: jobSource?.customer_signature || null,
      customer: {
        name: jobSource?.customer_name || getJobCustomerName(jobSource) || "",
        phone: jobSource?.customer_phone || jobSource?.customers?.phone || "",
      },
      vehicle: {
        make: "",
        model: modelPart,
        year,
        plate,
      },
      technician: cardTechnicians,
      jobDate: jobSource?.created_at
        ? new Date(jobSource.created_at).toLocaleDateString()
        : new Date().toLocaleDateString(),
      locationName: "",
      jobNumber:
        jobSource?.job_id ||
        jobSource?.job_code ||
        jobSource?.human_code ||
        "",
      status: jobSource?.status || "",
      services: serviceNames.length
        ? serviceNames
        : (jobSource?.services || []).map((s) =>
            typeof s === "string" ? s : s?.name || ""
          ).filter(Boolean),
      skus: [],
      additionalNotes: jobSource?.additional_notes || "",
    };
  }, [
    services,
    getGroupMemberNames,
    getStaffOrGroupName,
    resolvedCustomerEmail,
    customerEmail,
  ]);

  const handleOpenJobCard = async () => {
    if (!job?.id) return;
    setLoadingJobCard(true);
    try {
      let jobSource = job;
      try {
        const fresh = await jobsAPI.getById(job.id);
        if (fresh?.id || fresh?.job) {
          jobSource = fresh.job || fresh;
        }
      } catch (fetchErr) {
        console.warn("Could not refresh job for job card; using current job", fetchErr);
      }
      setJobCardData(buildJobCardFromJob(jobSource));
      setShowJobCard(true);
    } catch (err) {
      console.error("Error opening job card:", err);
      showError("Error", "Failed to open service job card");
    } finally {
      setLoadingJobCard(false);
    }
  };

  const handleSendRefundEmail = async () => {
    if (!job?.id) return;
    if (!isJobRefundReceiptAvailable(job)) return;
    if (!hasCustomerEmail) {
      showError("No email", "No customer email on file for this job.");
      return;
    }

    try {
      setSendingRefundEmail(true);
      const response = await invoicePdfAPI.sendRefundEmail(job.id);
      if (response.success) {
        showSuccess(
          "Refund receipt sent",
          `Refund slip emailed to ${response.to || customerEmail}`
        );
      } else {
        showError("Send failed", response.message || "Failed to send refund receipt email");
      }
    } catch (err) {
      console.error("Error sending refund email:", err);
      showError("Send failed", err.response?.data?.message || "Failed to send refund receipt email");
    } finally {
      setSendingRefundEmail(false);
    }
  };

  const handleSave = async () => {
    try {
      setSaving(true);

      const assignedStaffIds = new Set();
      (editedJob.stages || []).forEach(stage => {
        if (stage.staffId && !(typeof stage.staffId === 'string' && stage.staffId.startsWith('group_'))) {
          const staffIdNum = parseInt(stage.staffId);
          if (!isNaN(staffIdNum)) assignedStaffIds.add(staffIdNum);
        }
      });

      const normalizedStages = (editedJob.stages || []).map((stage) => {
        if (!stage || typeof stage !== 'object') return stage;
        const { originalIndex: _originalIndex, ...rest } = stage;
        const staffId = rest.staffId ?? rest.staff_id ?? null;
        return { ...rest, staffId: staffId || null };
      });

      const updateData = {
        status: editedJob.status,
        bay: editedJob.bay,
        pre_inspection: editedJob.preInspection || editedJob.pre_inspection,
        stages: normalizedStages,
        progress: editedJob.progress,
        services: editedJob.services,
        assigned_staff_ids: Array.from(assignedStaffIds),
        priority: normalizeJobPriority(editedJob.priority),
        ...jobOptionalFieldsForApi(editedJob),
        ...requestedDeliveryForApi(editedJob)
      };

      await jobsAPI.update(job.id, updateData);

      const chargesToSync = [...pendingServiceCharges];
      let lastBalanceDue = null;
      for (const charge of chargesToSync) {
        const chargeRes = await jobBillingAPI.addServiceCharge(job.id, {
          service_id: charge.serviceId,
          price: charge.price,
          tax_rate: charge.taxRate || 0,
          is_upsell: charge.isUpsell !== false,
          below_base_price_reason: charge.belowBasePriceReason || "",
        });
        if (chargeRes?.invoice?.balanceDue != null) {
          lastBalanceDue = chargeRes.invoice.balanceDue;
          setBillingData(chargeRes.invoice);
        }
      }

      setPendingServiceCharges([]);
      resetAddServicePanel();
      setIsEditing(false);
      setSaving(false);

      // Show refreshing state and update the job data
      setRefreshing(true);
      try {
        if (chargesToSync.length > 0) {
          await fetchBillingData();
        }
        if (onJobUpdated) {
          await onJobUpdated(job.id);
        } else if (onJobUpdate) {
          await onJobUpdate();
        }
        if (chargesToSync.length > 0) {
          const balanceMsg =
            lastBalanceDue != null
              ? ` New balance due: ${formatMoney(lastBalanceDue)}.`
              : "";
          showSuccess(
            "Job saved",
            `${chargesToSync.length} service charge${chargesToSync.length > 1 ? "s" : ""} applied.${balanceMsg}`
          );
        }
      } catch (err) {
        console.error("Error refreshing job data:", err);
      } finally {
        setRefreshing(false);
      }
    } catch (err) {
      console.error("Error updating job:", err);
      showError("Error", "Failed to update job: " + (err.response?.data?.error || err.message));
      setSaving(false);
    }
  };

  const handleStageStatusChange = (stageIndex, newStatus) => {
    const updatedStages = [...(editedJob.stages || [])];
    updatedStages[stageIndex] = applyStageStatusTiming(updatedStages[stageIndex], newStatus);

    // Recalculate progress based on completed stages (driver relocation is optional — excluded)
    const progressStages = updatedStages.filter((s) => s && !isDriverStepName(s.name));
    const totalStages = progressStages.length;
    const completedStages = progressStages.filter(s =>
      s.status === 'Completed' || s.status === 'Done'
    ).length;
    const newProgress = totalStages > 0 ? Math.round((completedStages / totalStages) * 100) : 0;

    // Auto-update job status based on stage statuses
    let newJobStatus = editedJob.status;
    const currentStatus = String(editedJob.status || '').toLowerCase().replace(/\s+/g, '_');
    const hasActiveStage = updatedStages.some(s =>
      s.status === 'In Progress' && !isDriverStepName(s.name)
    );
    const hasCompletedStage = updatedStages.some(s =>
      (s.status === 'Completed' || s.status === 'Done') && !isDriverStepName(s.name)
    );

    // Not started → In Progress when a stage starts OR is completed (Tier 1 may mark Completed directly)
    if (currentStatus === 'not_started' || currentStatus === 'pending' || !currentStatus) {
      if (hasActiveStage || hasCompletedStage) {
        newJobStatus = 'in_progress';
      }
    }

    // Waiting (between steps) → In Progress when a stage is active
    if (currentStatus === 'waiting' && hasActiveStage) {
      newJobStatus = 'in_progress';
    }

    // In Progress → Waiting when job has activity but no stage currently running
    if (currentStatus === 'in_progress' && !hasActiveStage && hasCompletedStage) {
      newJobStatus = 'waiting';
    }

    // If all non-driver stages are completed, change to "Ready"
    if (completedStages === totalStages && totalStages > 0) {
      newJobStatus = 'Ready';
    }

    setEditedJob(prev => ({
      ...prev,
      stages: updatedStages,
      progress: newProgress,
      status: newJobStatus
    }));
  };

  const handleStageStaffChange = (stageIndex, newStaffId) => {
    const updatedStages = [...(editedJob.stages || [])];
    updatedStages[stageIndex] = { ...updatedStages[stageIndex], staffId: newStaffId || null };
    setEditedJob(prev => ({ ...prev, stages: updatedStages }));
  };

  const handleStageReimageNotesChange = (stageIndex, text) => {
    const updatedStages = [...(editedJob.stages || [])];
    if (!updatedStages[stageIndex]) return;
    updatedStages[stageIndex] = { ...updatedStages[stageIndex], reimageNotes: text };
    setEditedJob(prev => ({ ...prev, stages: updatedStages }));
  };

  // Get available services that are not already in the job
  const getAvailableServices = () => {
    const currentServiceIds = (editedJob.services || []).map(s =>
      typeof s === 'object' ? s.id : s
    );
    return allServices.filter(service => !currentServiceIds.includes(service.id));
  };

  // Add a new service to the job - INSERT BEFORE recheck/reimage stages
  const resetAddServicePanel = () => {
    setShowAddService(false);
    setSelectedNewService(null);
    setAddServiceChargeForm({
      price: "",
      taxTypeId: "",
      isUpsell: true,
      belowBasePriceReason: "",
    });
  };

  const handleConfirmAddService = () => {
    if (!selectedNewService) return;

    const service = allServices.find((s) => String(s.id) === String(selectedNewService));
    if (!service) return;

    const priceNum = parseFloat(addServiceChargeForm.price);
    if (!Number.isFinite(priceNum) || priceNum <= 0) {
      showError("Invalid price", "Enter a charge amount greater than zero.");
      return;
    }

    const basePrice = parseFloat(service.base_price) || 0;
    const belowReason = addServiceChargeForm.belowBasePriceReason.trim();
    if (priceNum < basePrice && !belowReason) {
      showError(
        "Reason required",
        "Please explain why the price is below the base rate."
      );
      return;
    }

    const taxRate = addServiceChargeForm.taxTypeId
      ? parseFloat(taxRates.find((t) => t.id === addServiceChargeForm.taxTypeId)?.rate) || 0
      : 0;

    // Add service ID to services array
    const updatedServices = [...(editedJob.services || []), service.id];

    // Create new stages for the service's Work steps only (respect step_type)
    const newServiceStages = (service.steps || service.default_steps || [])
      .filter(isServiceWorkStepDef)
      .map((step, idx) => ({
        name: `${service.name} — ${step.name || step.step_name || `Step ${idx + 1}`}`,
        status: "Waiting",
        staffId: null,
        serviceId: service.id,
        stepIndex: idx,
        expertiseId: step.expertise_id || null,
        stageType: STAGE_TYPES.SERVICE
      }));

    // Reconstruct stages in correct order: pre-job -> driver to workshop -> existing service -> new service -> driver to parking -> recheck -> reimage
    const { preJob, driverToWorkshop, serviceStages, driverToParking, recheck, reimage } = categorizedStages;

    // Remove originalIndex before saving
    const cleanStage = (s) => {
      const { originalIndex: _unused, ...clean } = s;
      return clean;
    };

    const updatedStages = [
      ...preJob.map(cleanStage),
      ...(driverToWorkshop.length
        ? driverToWorkshop.map(cleanStage)
        : DEFAULT_DRIVER_TO_WORKSHOP_STEPS.map((s) => ({
            name: s.name,
            status: "Waiting",
            staffId: null,
            stageType: s.stageType,
          }))),
      ...serviceStages.map(cleanStage),
      ...newServiceStages,
      ...(driverToParking.length
        ? driverToParking.map(cleanStage)
        : DEFAULT_DRIVER_TO_PARKING_STEPS.map((s) => ({
            name: s.name,
            status: "Waiting",
            staffId: null,
            stageType: s.stageType,
          }))),
      ...recheck.map(cleanStage),
      ...reimage.map(cleanStage)
    ];

    setEditedJob(prev => ({
      ...prev,
      services: updatedServices,
      stages: updatedStages
    }));

    setServices(prev => [...prev, service]);
    setPendingServiceCharges((prev) => [
      ...prev,
      {
        serviceId: service.id,
        serviceName: service.name,
        price: priceNum,
        taxRate,
        isUpsell: !!addServiceChargeForm.isUpsell,
        belowBasePriceReason: belowReason,
      },
    ]);
    resetAddServicePanel();
  };

  // Remove a service from the job
  const handleRemoveService = (serviceId) => {
    setConfirmation({
      isOpen: true,
      title: "Remove Service",
      message: "Are you sure you want to remove this service? This will remove all associated stages.",
      confirmLabel: "Remove",
      cancelLabel: "Cancel",
      onConfirm: () => {
        const updatedServices = (editedJob.services || []).filter(s => {
          const id = typeof s === 'object' ? s.id : s;
          return id !== serviceId;
        });

        const serviceName = services.find(s => s.id === serviceId)?.name || '';
        const updatedStages = (editedJob.stages || []).filter(stage => {
          if (stage.serviceId === serviceId) return false;
          if (serviceName && stage.name && stage.name.startsWith(`${serviceName} —`)) return false;
          return true;
        });

        setEditedJob(prev => ({
          ...prev,
          services: updatedServices,
          stages: updatedStages
        }));

        setServices(prev => prev.filter(s => s.id !== serviceId));
        setPendingServiceCharges((prev) =>
          prev.filter((c) => String(c.serviceId) !== String(serviceId))
        );
        setConfirmation(prev => ({ ...prev, isOpen: false }));
      }
    });
  };

  // Render staff/group dropdown for a stage with expertise filtering
  const renderStaffDropdown = (
    stageIndex,
    currentStaffId,
    expertiseId = null,
    forPrePostStep = false,
    forReimageStep = false
  ) => {
    const filteredByExpertise = getStaffForExpertise(expertiseId);
    const tierAssignable = forReimageStep
      ? isReimageStepAssignableStaff
      : forPrePostStep
        ? isPreJobStepAssignableStaff
        : isJobStepAssignableStaff;
    const tierFilteredByExpertise = filteredByExpertise.filter(tierAssignable);
    const filteredStaff = filterStaffForJobStepAssignment(
      tierFilteredByExpertise,
      currentStaffId
    );
    let filteredGroups = getGroupsForExpertise(expertiseId);
    filteredGroups = forReimageStep
      ? filteredGroups.filter((g) => isReimageStepAssignableGroup(g, staffList))
      : forPrePostStep
        ? filteredGroups.filter((g) => isPreJobStepAssignableGroup(g, staffList))
        : filteredGroups.filter(isJobStepAssignableGroup);
    const hasExpertiseFilter = !!expertiseId;

    return (
      <StageAssignmentSelect
        value={currentStaffId || ""}
        onChange={(val) => handleStageStaffChange(stageIndex, val)}
        staffList={locationScopedStaffList}
        filteredStaff={filteredStaff}
        filteredGroups={filteredGroups}
        fallbackStaff={
          hasExpertiseFilter && filteredStaff.length === 0
            ? filterStaffForJobStepAssignment(
                locationScopedStaffList.filter(tierAssignable),
                currentStaffId
              )
            : []
        }
        hasExpertiseFilter={hasExpertiseFilter}
        filteredByExpertiseEmpty={filteredByExpertise.length === 0}
        placeholder="Unassigned"
        minWidth={140}
      />
    );
  };

  useEffect(() => {
    consumedHighlightRef.current = false;
  }, [highlightDelayRequestId, job?.id]);

  useEffect(() => {
    if (!highlightDelayRequestId || consumedHighlightRef.current) return;
    const t = setTimeout(() => {
      const el =
        typeof document !== "undefined"
          ? document.getElementById(`delay-request-${highlightDelayRequestId}`)
          : null;
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "center" });
        consumedHighlightRef.current = true;
      }
    }, 450);
    return () => clearTimeout(t);
  }, [highlightDelayRequestId, job?.id]);

  const submitDelayReview = async (delayId, decision) => {
    if (!delayId || !canReviewDelayApprovals) return;
    setDelayReviewBusy(delayId);
    try {
      await jobsAPI.reviewDelayRequest(delayId, {
        decision,
        note: delayReviewNotes[delayId] || "",
      });
      showSuccess("Saved", decision === "approved" ? "Delay approved." : "Delay denied.");
      if (onDelayReviewed) await onDelayReviewed();
      if (onJobUpdated) await onJobUpdated(job.id);
      else if (onJobUpdate) await onJobUpdate();
    } catch (e) {
      showError("Review failed", e?.response?.data?.error || e.message);
    } finally {
      setDelayReviewBusy(null);
    }
  };

  const delayRequestsForJob = editedJob.delay_requests || job.delay_requests || [];
  const pendingDelayRows = useMemo(
    () =>
      (Array.isArray(delayRequestsForJob) ? delayRequestsForJob : []).filter(
        (r) => r && r.approval_status === "pending"
      ),
    [delayRequestsForJob]
  );

  const canEdit = () => {
    if (isTier7ReadOnly) return false;
    const status = (job.status || '').toLowerCase();
    return status !== 'completed' && status !== 'done';
  };

  const serviceCatalogLists = useMemo(
    () => [services, allServices],
    [services, allServices]
  );

  const jobServicesList = editedJob.services || job.services || [];

  // Render a section of stages (sectionOptions.sectionKind === 'reimage' adds notes under assigned re-image steps)
  const renderStageSection = (title, icon, stages, sectionColor, sectionOptions = {}) => {
    const {
      sectionKind,
      groupByService = false,
      forPrePostStep = false,
      forReimageStep = false,
    } = sectionOptions;
    if (stages.length === 0) return null;

    const serviceGroups = groupByService
      ? groupServiceStages(stages, serviceCatalogLists, jobServicesList)
      : null;
    const showServiceHeadings = groupByService && serviceGroups && serviceGroups.length > 1;

    const renderStageRow = (stage, stageDisplayName) => {
      const stageIndex = stage.originalIndex;
      const reimageNotesVal = stage.reimageNotes ?? stage.reimage_notes ?? "";
      const showReimageNotes = sectionKind === "reimage" && stage.staffId;

      return (
              <div
                key={stageIndex}
                style={{
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "stretch",
                  padding: "8px 10px",
                  background: "#FFFFFF",
                  borderRadius: 4,
                  border: "1px solid #E5E5E5"
                }}
              >
                <div style={{ flex: 1, width: "100%" }}>
                  <div style={{ fontWeight: 600, marginBottom: 2, fontSize: 13, color: "#1A1A1A" }}>
                    {stageDisplayName}
                    {resolveStageExpertiseId(stage, serviceCatalogLists) && (
                      <span style={{
                        fontSize: 10,
                        color: "#FF7A00",
                        marginLeft: 6,
                        background: "#FFF3E6",
                        padding: "2px 6px",
                        borderRadius: 4
                      }}>
                        Requires Expertise
                      </span>
                    )}
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 12, fontSize: 12, flexWrap: "wrap" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                      <FiClock size={11} color="#4B4B4B" />
                      {isEditing ? (
                        <select
                          value={stage.status}
                          onChange={(e) => handleStageStatusChange(stageIndex, e.target.value)}
                          style={{
                            padding: "2px 6px",
                            border: "1px solid #E5E5E5",
                            borderRadius: 4,
                            background: "white",
                            color: "#2E2E2E",
                            fontSize: 11,
                            height: 22,
                            cursor: "pointer"
                          }}
                        >
                          <option value="Waiting">Waiting</option>
                          <option value="In Progress">In Progress</option>
                          <option value="Completed">Completed</option>
                          <option value="Delayed">Delayed</option>
                        </select>
                      ) : (
                        <span style={{
                          padding: "2px 8px",
                          borderRadius: 4,
                          fontSize: 11,
                          fontWeight: 600,
                          background: stage.status === 'Completed' || stage.status === 'Done' ? '#DEF7EC' :
                            stage.status === 'In Progress' ? '#FEF3C7' :
                              stage.status === 'Delayed' ? '#FEE2E2' : '#F3F4F6',
                          color: stage.status === 'Completed' || stage.status === 'Done' ? '#03543F' :
                            stage.status === 'In Progress' ? '#92400E' :
                              stage.status === 'Delayed' ? '#991B1B' : '#4B5563'
                        }}>
                          {stage.status || 'Waiting'}
                        </span>
                      )}
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                      <FiUser size={11} color="#4B4B4B" />
                      {isEditing ? (
                        renderStaffDropdown(
                          stageIndex,
                          stage.staffId,
                          resolveStageExpertiseId(stage, serviceCatalogLists),
                          forPrePostStep,
                          forReimageStep
                        )
                      ) : (
                        <span style={{ color: "#4B4B4B" }}>
                          {renderStageAssigneeLabel(stage.staffId, { compact: true })}
                        </span>
                      )}
                    </div>
                  </div>
                  {(stage.started_at || stage.completed_at) && (
                    <div style={{ marginTop: 6, fontSize: 11, color: '#64748b', display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                      {stage.started_at && (
                        <span>Started: {new Date(stage.started_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                      )}
                      {stage.completed_at && (
                        <span>Completed: {new Date(stage.completed_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                      )}
                    </div>
                  )}
                </div>
                {(() => {
                  const stageDelays = sortDelaysNewestFirst(
                    getDelaysForStage(stageIndex, stage.name, job.delays || [])
                  );
                  if (stageDelays.length === 0) return null;
                  return (
                    <div
                      style={{
                        marginTop: 8,
                        paddingTop: 8,
                        borderTop: "1px solid #FECACA",
                      }}
                    >
                      <div
                        style={{
                          fontSize: 10,
                          fontWeight: 700,
                          color: "#991B1B",
                          textTransform: "uppercase",
                          letterSpacing: "0.04em",
                          marginBottom: 6,
                        }}
                      >
                        Delay details
                      </div>
                      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                        {stageDelays.map((d, di) => {
                          const msg = getDelayEntryMessage(d);
                          const byId = d.staff_id;
                          const byName = getStaffOrGroupName(byId);
                          const byLabel =
                            byName ||
                            resolveStaffNameFromList(byId, staffList) ||
                            (byId != null && byId !== ""
                              ? `Staff ID ${byId}`
                              : "Unknown");
                          const when = d.at
                            ? new Date(d.at).toLocaleString(undefined, {
                                dateStyle: "short",
                                timeStyle: "short",
                              })
                            : "";
                          return (
                            <div
                              key={`${d.at || "d"}-${stageIndex}-${di}`}
                              style={{
                                fontSize: 12,
                                padding: "6px 8px",
                                background: "#FEF2F2",
                                borderRadius: 4,
                                border: "1px solid #FECACA",
                                color: "#7f1d1d",
                              }}
                            >
                              <div style={{ fontWeight: 600, marginBottom: 2 }}>{msg}</div>
                              <div style={{ fontSize: 11, color: "#6B7280" }}>
                                Delayed by:{" "}
                                <span style={{ color: "#374151", fontWeight: 500 }}>{byLabel}</span>
                                {when ? <span> · {when}</span> : null}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })()}
                {showReimageNotes && (
                  <div style={{ marginTop: 10, paddingTop: 10, borderTop: "1px solid #E5E5E5" }}>
                    <div style={{ fontSize: 11, fontWeight: 600, color: "#5B21B6", marginBottom: 6 }}>
                      Re-image notes
                    </div>
                    {isEditing ? (
                      <textarea
                        value={reimageNotesVal}
                        onChange={(e) => handleStageReimageNotesChange(stageIndex, e.target.value)}
                        placeholder="Add notes for this re-image step…"
                        rows={3}
                        style={{
                          width: "100%",
                          boxSizing: "border-box",
                          padding: "8px 10px",
                          border: "1px solid #E5E5E5",
                          borderRadius: 4,
                          fontSize: 12,
                          color: "#2E2E2E",
                          resize: "vertical",
                          minHeight: 64,
                          fontFamily: "inherit"
                        }}
                      />
                    ) : (
                      <div style={{
                        fontSize: 12,
                        color: reimageNotesVal ? "#374151" : "#9CA3AF",
                        whiteSpace: "pre-wrap",
                        lineHeight: 1.45
                      }}>
                        {reimageNotesVal || "No notes yet."}
                      </div>
                    )}
                  </div>
                )}
              </div>
      );
    };

    const renderStageList = (stageList, stripServicePrefix = false) =>
      stageList.map((stage) =>
        renderStageRow(stage, getServiceStageDisplayName(stage, stripServicePrefix))
      );

    return (
      <div style={{
        background: "#f8fafc",
        borderRadius: 6,
        padding: "12px",
        marginBottom: 12,
        border: `1px solid ${sectionColor}30`
      }}>
        <h4 style={{
          margin: "0 0 10px 0",
          fontSize: 13,
          fontWeight: 600,
          color: sectionColor,
          display: "flex",
          alignItems: "center",
          gap: 6
        }}>
          {icon} {title}
        </h4>
        {showServiceHeadings ? (
          <div style={{ display: "grid", gap: 12 }}>
            {serviceGroups.map((group) => (
              <div key={group.key}>
                <div style={{
                  fontSize: 12,
                  fontWeight: 700,
                  color: sectionColor,
                  textTransform: "uppercase",
                  letterSpacing: "0.03em",
                  paddingBottom: 4,
                  borderBottom: `1px solid ${sectionColor}40`,
                }}>
                  {group.serviceName}
                </div>
                <div style={{ display: "grid", gap: 6, marginTop: 8 }}>
                  {renderStageList(group.stages, true)}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div style={{ display: "grid", gap: 6 }}>
            {renderStageList(stages, false)}
          </div>
        )}
      </div>
    );
  };

  return (
    <div
      className="crm-job-details-overlay"
      style={{
      position: "fixed",
      inset: 0,
      background: "rgba(0,0,0,0.4)",
      display: "flex",
      justifyContent: "center",
      alignItems: "center",
      zIndex: overlayZIndex,
      padding: isMobile ? "8px" : "16px",
      overflow: "hidden",
    }}>
      <div
        className="crm-job-details-shell crm-modal-responsive"
        style={{
        background: "#FFFFFF",
        borderRadius: 6,
        padding: isMobile ? 12 : 20,
        width: "min(95vw, 1200px)",
        maxHeight: isMobile ? "min(96vh, 100dvh)" : "90vh",
        display: "flex",
        flexDirection: "column",
        overflow: "hidden",
        boxShadow: "0 8px 32px rgba(0,0,0,0.12)",
        position: "relative",
        margin: "0 auto 24px",
        flexShrink: 0,
        boxSizing: "border-box",
      }}>
        {/* Header - sticky */}
        <div
          className="crm-job-details-header"
          style={{
          flexShrink: 0,
          position: "sticky",
          top: 0,
          zIndex: 20,
          margin: isMobile ? "-12px -12px 12px -12px" : "-20px -20px 16px -20px",
          padding: isMobile ? "12px 12px 10px" : "20px 20px 16px 20px",
          background: "#FFF3E6",
          borderBottom: "1px solid rgba(255, 122, 0, 0.2)",
          borderRadius: "6px 6px 0 0"
        }}>
          {/* Row 1: Title + Timer; actions wrap on mobile */}
          <div className="crm-job-details-header-top">
            <div className="crm-job-details-header-title-row">
              <button
                type="button"
                onClick={onClose}
                aria-label="Go back"
                className="crm-job-details-back-btn"
              >
                <FiArrowLeft size={18} />
              </button>
              <h2>
                {getJobDisplayLabel(job)} — {getJobCustomerName(job)}
              </h2>
              {!isMobile && (
              <>
                <CreationTimer job={job} variant="default" />
                <LiveTimer
                  startTime={getJobTimerStartTime(job)}
                  status={job?.status}
                  bufferMinutes={jobBufferMinutes}
                  variant="default"
                />
              </>
              )}
            </div>
            <div className="crm-job-details-header-actions-col">
            <div className="crm-job-details-header-actions crm-job-details-header-actions-primary">
            {!isTier7ReadOnly && (
            <>
            {/* Original/Modified Job Details Button - Shown for reimage jobs */}
            {(job.is_reimage === true || job.is_reimage === 'true' || job.is_reimage === 1 || job.is_reimage === 't' || job.parent_job_id) && (
              <button
                onClick={fetchOriginalJobDetails}
                disabled={loadingOriginalJob || !job.parent_job_id}
                title={!job.parent_job_id ? "No parent job linked yet" : "View original job details"}
                style={{
                  padding: "6px 12px",
                  background: loadingOriginalJob ? "#9CA3AF" : (!job.parent_job_id ? "#D1D5DB" : "#3B82F6"),
                  color: "white",
                  border: "none",
                  borderRadius: 4,
                  cursor: (loadingOriginalJob || !job.parent_job_id) ? "not-allowed" : "pointer",
                  display: "flex",
                  alignItems: "center",
                  gap: 4,
                  fontSize: 14,
                  fontWeight: 500
                }}
              >
                📋 {loadingOriginalJob ? "Please wait…" : "Original Job Details"}
              </button>
            )}

            {/* Invoice / proforma PDF — works before billing is saved */}
            {job?.id && (
              <button
                onClick={handleDownloadInvoicePdf}
                style={{
                  padding: "6px 12px",
                  background: "#3B82F6",
                  color: "white",
                  border: "none",
                  borderRadius: 4,
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  gap: 4,
                  fontSize: 14,
                  fontWeight: 500,
                  transition: "all 0.2s ease"
                }}
                title={billingData ? "Download invoice PDF (full billing detail)" : "Download proforma PDF (list prices until billing is added)"}
                onMouseEnter={(e) => {
                  e.currentTarget.style.background = "#2563EB";
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.background = "#3B82F6";
                }}
              >
                <FiDownload size={14} />
                {billingData ? "Invoice" : "Proforma"}
              </button>
            )}

            {/* Service Job Card (with saved customer signature) */}
            {job?.id && (
              <button
                onClick={handleOpenJobCard}
                disabled={loadingJobCard}
                style={{
                  padding: "6px 12px",
                  background: loadingJobCard ? "#9CA3AF" : "#111827",
                  color: "white",
                  border: "none",
                  borderRadius: 4,
                  cursor: loadingJobCard ? "not-allowed" : "pointer",
                  display: "flex",
                  alignItems: "center",
                  gap: 4,
                  fontSize: 14,
                  fontWeight: 500,
                  transition: "all 0.2s ease"
                }}
                title="Open service job card"
                onMouseEnter={(e) => {
                  if (loadingJobCard) return;
                  e.currentTarget.style.background = "#1F2937";
                }}
                onMouseLeave={(e) => {
                  if (loadingJobCard) return;
                  e.currentTarget.style.background = "#111827";
                }}
              >
                <FiFileText size={14} />
                {loadingJobCard ? "Opening…" : "Job Card"}
              </button>
            )}

            {/* Refund Button */}
            <button
              onClick={handleOpenRefundModal}
              disabled={isJobRefundLocked(job)}
              style={{
                padding: "6px 12px",
                background: isJobRefundLocked(job) ? "#9CA3AF" : "#EF4444",
                color: "white",
                border: "none",
                borderRadius: 4,
                cursor: isJobRefundLocked(job) ? "not-allowed" : "pointer",
                display: "flex",
                alignItems: "center",
                gap: 4,
                fontSize: 14,
                fontWeight: 500,
                opacity: isJobRefundLocked(job) ? 0.6 : 1
              }}
              title={
                isJobRefundLocked(job)
                  ? (String(job.status || '').toLowerCase() === 'cancelled'
                    ? "Job Cancelled"
                    : "Already Refunded")
                  : "Process Refund"
              }
            >
              <FiRotateCcw size={14} />
              {String(job.status || '').toLowerCase() === 'cancelled'
                ? 'Cancelled'
                : isJobRefundLocked(job)
                  ? 'Refunded'
                  : 'Refund'}
            </button>

            {/* Grant offer to customer (tier 1, 1A, 2, 3, 4) */}
            {isTier1To4 && job.customer_id && (
              <button
                onClick={handleOpenGrantOfferModal}
                style={{
                  padding: "6px 12px",
                  background: "#FF7A00",
                  color: "white",
                  border: "none",
                  borderRadius: 4,
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  gap: 4,
                  fontSize: 14,
                  fontWeight: 500
                }}
                title="Grant an offer to this customer (e.g. free wash on next visit)"
              >
                <FiGift size={14} />
                Grant offer
              </button>
            )}

            {/* Download Refund Receipt Button (shows when refunded with payment) */}
            {isJobRefundReceiptAvailable(job) ? (
              <button
                onClick={handleDownloadRefundPdf}
                style={{
                  padding: "6px 12px",
                  background: "#991B1B",
                  color: "white",
                  border: "none",
                  borderRadius: 4,
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  gap: 4,
                  fontSize: 14,
                  fontWeight: 500,
                  transition: "all 0.2s ease"
                }}
                title="Download Refund Receipt"
                onMouseEnter={(e) => {
                  e.currentTarget.style.background = "#7F1D1D";
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.background = "#991B1B";
                }}
              >
                <FiDownload size={14} />
                Refund Receipt
              </button>
            ) : null}

            {/* Payment Status Button */}
            <button
              onClick={handleOpenPaymentModal}
              style={{
                padding: "6px 12px",
                background: "#10B981",
                color: "white",
                border: "none",
                borderRadius: 4,
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                gap: 4,
                fontSize: 14,
                fontWeight: 500
              }}
            >
              <FiDollarSign size={14} />
              Payment
            </button>

            {canEdit() && (
              isEditing ? (
                <button
                  onClick={handleSave}
                  disabled={saving}
                  style={{
                    padding: "6px 12px",
                    background: "#FF7A00",
                    color: "white",
                    border: "none",
                    borderRadius: 4,
                    cursor: saving ? "not-allowed" : "pointer",
                    display: "flex",
                    alignItems: "center",
                    gap: 4,
                    fontSize: 14,
                    fontWeight: 500
                  }}
                >
                  <FiSave size={14} />
                  {saving ? "Saving..." : "Save"}
                </button>
              ) : (
                <button
                  onClick={() => {
                    setPendingServiceCharges([]);
                    resetAddServicePanel();
                    setIsEditing(true);
                  }}
                  style={{
                    padding: "6px 12px",
                    background: "#FF7A00",
                    color: "white",
                    border: "none",
                    borderRadius: 4,
                    cursor: "pointer",
                    display: "flex",
                    alignItems: "center",
                    gap: 4,
                    fontSize: 14,
                    fontWeight: 500
                  }}
                >
                  <FiEdit size={14} />
                  Edit
                </button>
              )
            )}
            </>
            )}
            </div>

            {!isTier7ReadOnly && (job?.id || isJobRefundReceiptAvailable(job)) && (
              <div className="crm-job-details-header-actions crm-job-details-header-actions-email">
                {job?.id && (
                  <button
                    onClick={handleSendInvoiceEmail}
                    disabled={!hasCustomerEmail || sendingInvoiceEmail}
                    style={{
                      padding: "6px 12px",
                      background: !hasCustomerEmail || sendingInvoiceEmail ? "#9CA3AF" : "#2563EB",
                      color: "white",
                      border: "none",
                      borderRadius: 4,
                      cursor: !hasCustomerEmail || sendingInvoiceEmail ? "not-allowed" : "pointer",
                      display: "flex",
                      alignItems: "center",
                      gap: 4,
                      fontSize: 14,
                      fontWeight: 500,
                      opacity: !hasCustomerEmail ? 0.65 : 1,
                      transition: "all 0.2s ease"
                    }}
                    title={
                      hasCustomerEmail
                        ? (billingData ? "Email invoice PDF to customer" : "Email proforma PDF to customer")
                        : "No customer email on file"
                    }
                    onMouseEnter={(e) => {
                      if (!hasCustomerEmail || sendingInvoiceEmail) return;
                      e.currentTarget.style.background = "#1D4ED8";
                    }}
                    onMouseLeave={(e) => {
                      if (!hasCustomerEmail || sendingInvoiceEmail) return;
                      e.currentTarget.style.background = "#2563EB";
                    }}
                  >
                    <FiSend size={14} />
                    {sendingInvoiceEmail ? "Sending…" : "Send Invoice"}
                  </button>
                )}
                {isJobRefundReceiptAvailable(job) && (
                  <button
                    onClick={handleSendRefundEmail}
                    disabled={!hasCustomerEmail || sendingRefundEmail}
                    style={{
                      padding: "6px 12px",
                      background: !hasCustomerEmail || sendingRefundEmail ? "#9CA3AF" : "#7F1D1D",
                      color: "white",
                      border: "none",
                      borderRadius: 4,
                      cursor: !hasCustomerEmail || sendingRefundEmail ? "not-allowed" : "pointer",
                      display: "flex",
                      alignItems: "center",
                      gap: 4,
                      fontSize: 14,
                      fontWeight: 500,
                      opacity: !hasCustomerEmail ? 0.65 : 1,
                      transition: "all 0.2s ease"
                    }}
                    title={
                      hasCustomerEmail
                        ? "Email refund receipt PDF to customer"
                        : "No customer email on file"
                    }
                    onMouseEnter={(e) => {
                      if (!hasCustomerEmail || sendingRefundEmail) return;
                      e.currentTarget.style.background = "#991B1B";
                    }}
                    onMouseLeave={(e) => {
                      if (!hasCustomerEmail || sendingRefundEmail) return;
                      e.currentTarget.style.background = "#7F1D1D";
                    }}
                  >
                    <FiSend size={14} />
                    {sendingRefundEmail ? "Sending…" : "Send Refund Slip"}
                  </button>
                )}
              </div>
            )}
            </div>
          </div>
          {isMobile && (
            <div style={{ marginBottom: 8, display: "flex", flexWrap: "wrap", gap: 8 }}>
              <CreationTimer job={job} variant="default" />
              <LiveTimer
                startTime={getJobTimerStartTime(job)}
                status={job?.status}
                bufferMinutes={jobBufferMinutes}
                variant="default"
              />
            </div>
          )}
          {/* Row 2: Vehicle line */}
          <p style={{ margin: 0, color: "#4B4B4B", fontSize: isMobile ? 13 : 14, lineHeight: 1.4, wordBreak: "break-word" }}>
            {job.vehicle} • Bay: {isEditing ? (
              <input
                value={editedJob.bay || ''}
                onChange={(e) => setEditedJob(prev => ({ ...prev, bay: e.target.value }))}
                style={{
                  padding: "4px 8px",
                  border: "1px solid #E5E5E5",
                  borderRadius: 4,
                  fontSize: 14
                }}
              />
            ) : (job.bay || 'Not assigned')}
          </p>
        </div>

        {/* Scrollable body */}
        <div className="crm-job-details-body">
        {canReviewDelayApprovals &&
          Array.isArray(delayRequestsForJob) &&
          delayRequestsForJob.length > 0 && (
            <div
              style={{
                marginBottom: 20,
                padding: 14,
                borderRadius: 8,
                border: "1px solid #FDBA74",
                background: "linear-gradient(180deg, #FFF7ED 0%, #FFFBF5 100%)",
              }}
            >
              <h3
                style={{
                  margin: "0 0 10px 0",
                  fontSize: 15,
                  fontWeight: 700,
                  color: "#9A3412",
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                }}
              >
                <FiAlertCircle size={18} />
                Delay reporting & approval
              </h3>
              <p style={{ margin: "0 0 12px 0", fontSize: 12, color: "#7C2D12", lineHeight: 1.45 }}>
                Tier 4/5 delay reasons are logged here. Approve or deny each pending request; actions are
                recorded with your user account.
              </p>
              <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                {delayRequestsForJob.map((row) => {
                  const isPending = row.approval_status === "pending";
                  const isHighlight =
                    highlightDelayRequestId && String(row.id) === String(highlightDelayRequestId);
                  const audit = Array.isArray(row.approval_audit) ? row.approval_audit : [];
                  return (
                    <div
                      key={row.id}
                      id={`delay-request-${row.id}`}
                      style={{
                        padding: 12,
                        borderRadius: 8,
                        border: isHighlight ? "2px solid #EA580C" : "1px solid #FED7AA",
                        background: isPending ? "#FFFFFF" : "#F8FAFC",
                        boxShadow: isHighlight ? "0 0 0 3px rgba(234, 88, 12, 0.2)" : "none",
                      }}
                    >
                      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: 8 }}>
                        <div>
                          <div style={{ fontWeight: 700, fontSize: 13, color: "#1F2937" }}>
                            {row.step_name || "Service step"}
                            {row.stage_index != null ? (
                              <span style={{ fontWeight: 500, color: "#64748B" }}>
                                {" "}
                                · Stage {Number(row.stage_index) + 1}
                              </span>
                            ) : null}
                          </div>
                          <div style={{ fontSize: 12, color: "#475569", marginTop: 4 }}>{row.reason}</div>
                          <div style={{ fontSize: 11, color: "#94A3B8", marginTop: 6 }}>
                            Reported {row.reported_at ? new Date(row.reported_at).toLocaleString() : "—"}
                            {row.minutes != null ? ` · +${row.minutes} min` : ""}
                          </div>
                        </div>
                        <div
                          style={{
                            fontSize: 11,
                            fontWeight: 700,
                            textTransform: "uppercase",
                            letterSpacing: 0.4,
                            color:
                              row.approval_status === "approved"
                                ? "#059669"
                                : row.approval_status === "denied"
                                  ? "#DC2626"
                                  : row.approval_status === "not_required"
                                    ? "#64748B"
                                    : "#D97706",
                          }}
                        >
                          {row.approval_status === "pending"
                            ? "Pending"
                            : row.approval_status === "not_required"
                              ? "Auto (no approval)"
                              : row.approval_status}
                        </div>
                      </div>
                      {!isPending && (row.reviewed_at || row.reviewed_by) && (
                        <div style={{ fontSize: 11, color: "#64748B", marginTop: 8 }}>
                          Reviewed{" "}
                          {row.reviewed_at ? new Date(row.reviewed_at).toLocaleString() : "—"}
                          {row.reviewed_by != null ? ` · reviewer user #${row.reviewed_by}` : ""}
                          {row.review_note ? ` · “${row.review_note}”` : ""}
                        </div>
                      )}
                      {audit.length > 0 && (
                        <details style={{ marginTop: 10, fontSize: 11, color: "#475569" }}>
                          <summary style={{ cursor: "pointer", fontWeight: 600 }}>Activity log</summary>
                          <ul style={{ margin: "8px 0 0 18px", padding: 0 }}>
                            {audit.map((a, i) => (
                              <li key={i} style={{ marginBottom: 4 }}>
                                {(a.action || "").toString()} by user #{(a.user_id ?? a.actor) || "?"}{" "}
                                {a.at ? `at ${new Date(a.at).toLocaleString()}` : ""}
                                {a.note ? ` — ${a.note}` : ""}
                              </li>
                            ))}
                          </ul>
                        </details>
                      )}
                      {isPending && (
                        <div style={{ marginTop: 12, borderTop: "1px solid #F1F5F9", paddingTop: 12 }}>
                          <label style={{ fontSize: 11, fontWeight: 600, color: "#334155", display: "block", marginBottom: 6 }}>
                            Note for the log (optional)
                          </label>
                          <textarea
                            value={delayReviewNotes[row.id] || ""}
                            onChange={(e) =>
                              setDelayReviewNotes((prev) => ({ ...prev, [row.id]: e.target.value }))
                            }
                            rows={2}
                            placeholder="Context for approve/deny…"
                            style={{
                              width: "100%",
                              boxSizing: "border-box",
                              marginBottom: 10,
                              padding: "8px 10px",
                              borderRadius: 6,
                              border: "1px solid #E2E8F0",
                              fontSize: 12,
                              resize: "vertical",
                              fontFamily: "inherit",
                            }}
                          />
                          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                            <button
                              type="button"
                              disabled={delayReviewBusy === row.id}
                              onClick={() => submitDelayReview(row.id, "approved")}
                              style={{
                                padding: "8px 16px",
                                borderRadius: 6,
                                border: "none",
                                background: "#059669",
                                color: "#fff",
                                fontWeight: 700,
                                fontSize: 12,
                                cursor: delayReviewBusy === row.id ? "wait" : "pointer",
                                opacity: delayReviewBusy === row.id ? 0.7 : 1,
                              }}
                            >
                              Approve delay
                            </button>
                            <button
                              type="button"
                              disabled={delayReviewBusy === row.id}
                              onClick={() => submitDelayReview(row.id, "denied")}
                              style={{
                                padding: "8px 16px",
                                borderRadius: 6,
                                border: "1px solid #DC2626",
                                background: "#fff",
                                color: "#DC2626",
                                fontWeight: 700,
                                fontSize: 12,
                                cursor: delayReviewBusy === row.id ? "wait" : "pointer",
                                opacity: delayReviewBusy === row.id ? 0.7 : 1,
                              }}
                            >
                              Deny delay
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        {/* Job Info Grid */}
        <div className="crm-job-details-two-col">
          <div style={{ display: "flex", flexDirection: "column", gap: 12, minWidth: 0 }}>
            <div style={JOB_MODAL_SECTION.card}>
            <h3 style={JOB_MODAL_SECTION.title}>Job Information</h3>
            <div style={{ display: "grid", gap: 6 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ color: "#4B4B4B", fontSize: 14 }}>Status:</span>
                {isEditing && !isTerminalJobStatus(editedJob.status) ? (
                  <select
                    value={String(editedJob.status || 'not_started').toLowerCase().replace(/\s+/g, '_')}
                    onChange={(e) => setEditedJob(prev => ({ ...prev, status: e.target.value }))}
                    style={{
                      padding: "4px 8px",
                      border: "1px solid #E5E5E5",
                      borderRadius: 4,
                      fontSize: 14,
                      height: 28
                    }}
                  >
                    <option value="not_started">Not Started</option>
                    <option value="waiting">Waiting</option>
                    <option value="in_progress">In Progress</option>
                    <option value="Ready">Ready</option>
                    <option value="Delayed">Delayed</option>
                    <option value="Completed">Completed</option>
                  </select>
                ) : isEditing && isTerminalJobStatus(editedJob.status) ? (
                  <span style={{
                    padding: "2px 8px",
                    borderRadius: 4,
                    background: "#FFF3E6",
                    color: "#2E2E2E",
                    fontSize: 14,
                    border: "1px solid #FF7A00"
                  }}>
                    {formatJobStatusLabel(editedJob.status)}
                  </span>
                ) : (
                  <span style={{
                    padding: "2px 8px",
                    borderRadius: 4,
                    background: "#FFF3E6",
                    color: "#2E2E2E",
                    border: "1px solid #FF7A00",
                    fontWeight: 500,
                    fontSize: 12
                  }}>
                    {formatJobStatusLabel(job.status)}
                  </span>
                )}
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ color: "#4B4B4B", fontSize: 14 }}>Priority:</span>
                {isEditing && isOngoingJobStatus(editedJob.status) ? (
                  <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                    <span
                      style={{
                        fontSize: "0.8rem",
                        color: normalizeJobPriority(editedJob.priority) === "normal" ? "#10b981" : "#94a3b8",
                        fontWeight: normalizeJobPriority(editedJob.priority) === "normal" ? 600 : 400,
                      }}
                    >
                      Normal
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setEditedJob((prev) => ({
                          ...prev,
                          priority:
                            normalizeJobPriority(prev.priority) === "high" ? "normal" : "high",
                        }))
                      }
                      style={{
                        width: "48px",
                        height: "26px",
                        borderRadius: "13px",
                        border: "none",
                        background:
                          normalizeJobPriority(editedJob.priority) === "high" ? "#ef4444" : "#d1d5db",
                        position: "relative",
                        cursor: "pointer",
                        transition: "background-color 0.2s ease",
                        padding: 0,
                      }}
                      aria-label="Toggle high priority"
                    >
                      <div
                        style={{
                          width: "22px",
                          height: "22px",
                          borderRadius: "50%",
                          background: "white",
                          position: "absolute",
                          top: "2px",
                          left:
                            normalizeJobPriority(editedJob.priority) === "high" ? "24px" : "2px",
                          transition: "left 0.2s ease",
                          boxShadow: "0 1px 3px rgba(0,0,0,0.2)",
                        }}
                      />
                    </button>
                    <span
                      style={{
                        fontSize: "0.8rem",
                        color: normalizeJobPriority(editedJob.priority) === "high" ? "#ef4444" : "#94a3b8",
                        fontWeight: normalizeJobPriority(editedJob.priority) === "high" ? 600 : 400,
                      }}
                    >
                      High
                    </span>
                  </div>
                ) : (
                  <span
                    style={{
                      padding: "2px 8px",
                      borderRadius: 4,
                      background:
                        normalizeJobPriority(editedJob.priority) === "high" ? "#FEF2F2" : "#F3F4F6",
                      color: normalizeJobPriority(editedJob.priority) === "high" ? "#B91C1C" : "#4B5563",
                      border: `1px solid ${
                        normalizeJobPriority(editedJob.priority) === "high" ? "#FECACA" : "#E5E7EB"
                      }`,
                      fontWeight: 600,
                      fontSize: 12,
                    }}
                  >
                    {normalizeJobPriority(editedJob.priority) === "high" ? "High priority" : "Normal"}
                  </span>
                )}
              </div>
              {(creationToStartMinutes != null || job.summary?.creation_to_start_minutes != null) && (
                <div style={{ display: "flex", justifyContent: "space-between" }}>
                  <span style={{ color: "#4B4B4B", fontSize: 14 }}>Creation to start:</span>
                  <span style={{ fontSize: 14, color: "#0369a1", fontWeight: 600 }}>
                    {formatCreationTimerMinutes(
                      creationToStartMinutes ?? job.summary?.creation_to_start_minutes
                    )}
                  </span>
                </div>
              )}
              {job.summary && (
                <>
                  <div style={{ display: "flex", justifyContent: "space-between" }}>
                    <span style={{ color: "#4B4B4B", fontSize: 14 }}>Job time (excl. buffer):</span>
                    <span style={{ fontSize: 14, color: "#2E2E2E" }}>
                      {formatDuration(job.summary.total_duration_minutes)}
                    </span>
                  </div>
                  {(() => {
                    let buf = Number(job.summary.buffer_time_minutes);
                    if (!Number.isFinite(buf) || buf <= 0) {
                      try {
                        const d =
                          typeof job.details === "string" ? JSON.parse(job.details) : job.details;
                        buf = Number(d?.buffer_time_minutes) || 0;
                      } catch {
                        buf = 0;
                      }
                    }
                    if (buf <= 0) return null;
                    return (
                      <div style={{ display: "flex", justifyContent: "space-between", marginTop: 6 }}>
                        <span style={{ color: "#4B4B4B", fontSize: 14 }}>Buffer (between steps):</span>
                        <span style={{ fontSize: 14, color: "#b45309" }}>{formatDuration(buf)}</span>
                      </div>
                    );
                  })()}
                </>
              )}
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                <span style={{ color: "#4B4B4B", fontSize: 14 }}>Services:</span>
                <div style={{ fontSize: 14, color: "#2E2E2E", textAlign: "right", maxWidth: "60%" }}>
                  {loadingData ? (
                    <CrmSkeleton name="job-details-modal-services" loading={true} layout="job-details-modal-services">
                      <div style={{ minHeight: 24, width: "100%", maxWidth: 280, marginLeft: "auto" }} />
                    </CrmSkeleton>
                  ) : services.length > 0 ? (
                    <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                      {services.map(s => {
                        const pendingCharge = pendingServiceCharges.find(
                          (c) => String(c.serviceId) === String(s.id)
                        );
                        return (
                        <div key={s.id} style={{ display: "flex", alignItems: "center", gap: 6, justifyContent: "flex-end", flexWrap: "wrap" }}>
                          <span>{s.name}</span>
                          {pendingCharge && (
                            <span
                              title={`Charge pending: ${formatMoney(pendingCharge.price)}${pendingCharge.taxRate ? ` + ${pendingCharge.taxRate}% tax` : ""}`}
                              style={{
                                fontSize: 10,
                                fontWeight: 600,
                                padding: "2px 6px",
                                borderRadius: 999,
                                background: "#FFF7ED",
                                color: "#C2410C",
                                border: "1px solid #FDBA74",
                                whiteSpace: "nowrap",
                              }}
                            >
                              {formatMoney(pendingCharge.price)} pending
                            </span>
                          )}
                          {isEditing && (
                            <button
                              onClick={() => handleRemoveService(s.id)}
                              style={{
                                background: "transparent",
                                border: "none",
                                color: "#ef4444",
                                cursor: "pointer",
                                padding: 2,
                                display: "flex",
                                alignItems: "center"
                              }}
                              title="Remove service"
                            >
                              <FiX size={12} />
                            </button>
                          )}
                        </div>
                        );
                      })}
                    </div>
                  ) : (
                    "No services assigned"
                  )}
                </div>
              </div>
              {isEditing && (
                <div style={{ marginTop: 8 }}>
                  {!showAddService ? (
                    <button
                      onClick={() => setShowAddService(true)}
                      style={{
                        padding: "6px 12px",
                        background: "#f0f9ff",
                        border: "1px solid #0284c7",
                        borderRadius: 4,
                        color: "#0284c7",
                        fontSize: 12,
                        fontWeight: 500,
                        cursor: "pointer",
                        display: "flex",
                        alignItems: "center",
                        gap: 4
                      }}
                    >
                      <FiPlus size={12} /> Add Service
                    </button>
                  ) : (
                    <div style={{
                      marginTop: 4,
                      padding: 10,
                      background: "#f8fafc",
                      border: "1px solid #e2e8f0",
                      borderRadius: 6,
                      display: "flex",
                      flexDirection: "column",
                      gap: 8,
                    }}>
                      <div style={{ fontSize: 11, fontWeight: 600, color: "#374151" }}>
                        Add service & charge
                      </div>
                      <select
                        value={selectedNewService || ''}
                        onChange={(e) => {
                          const id = e.target.value;
                          setSelectedNewService(id || null);
                          if (id) {
                            const svc = allServices.find((s) => String(s.id) === String(id));
                            const bp = parseFloat(svc?.base_price) || 0;
                            setAddServiceChargeForm((prev) => ({
                              ...prev,
                              price: bp > 0 ? String(bp) : "",
                              belowBasePriceReason: "",
                            }));
                          }
                        }}
                        style={{
                          padding: "6px 8px",
                          border: "1px solid #E5E5E5",
                          borderRadius: 4,
                          fontSize: 12,
                          width: "100%",
                          maxWidth: 320,
                        }}
                      >
                        <option value="">Select service...</option>
                        {getAvailableServices().map(s => (
                          <option key={s.id} value={s.id}>{s.name}</option>
                        ))}
                      </select>
                      {selectedNewService && (() => {
                        const svc = allServices.find((s) => String(s.id) === String(selectedNewService));
                        const basePrice = parseFloat(svc?.base_price) || 0;
                        const priceNum = parseFloat(addServiceChargeForm.price);
                        const showBelowBase =
                          basePrice > 0 &&
                          Number.isFinite(priceNum) &&
                          priceNum < basePrice;
                        return (
                          <>
                            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                              <div style={{ position: "relative", width: 110 }}>
                                <span style={{
                                  position: "absolute",
                                  left: 8,
                                  top: "50%",
                                  transform: "translateY(-50%)",
                                  color: "#6B7280",
                                  fontSize: 11,
                                }}>{getCurrSym()}</span>
                                <input
                                  type="number"
                                  {...moneyNumericProps}
                                  value={addServiceChargeForm.price}
                                  onChange={(e) =>
                                    setAddServiceChargeForm((prev) => ({
                                      ...prev,
                                      price: e.target.value,
                                    }))
                                  }
                                  placeholder="0.00"
                                  min="0"
                                  step="0.01"
                                  style={{
                                    width: "100%",
                                    padding: "6px 8px 6px 22px",
                                    border: "1px solid #E5E5E5",
                                    borderRadius: 4,
                                    fontSize: 12,
                                    boxSizing: "border-box",
                                  }}
                                />
                              </div>
                              <select
                                value={addServiceChargeForm.taxTypeId}
                                onChange={(e) =>
                                  setAddServiceChargeForm((prev) => ({
                                    ...prev,
                                    taxTypeId: e.target.value,
                                  }))
                                }
                                disabled={loadingTaxRates}
                                style={{
                                  padding: "6px 8px",
                                  border: "1px solid #E5E5E5",
                                  borderRadius: 4,
                                  fontSize: 12,
                                  minWidth: 120,
                                }}
                              >
                                <option value="">No tax</option>
                                {taxRates.map((t) => (
                                  <option key={t.id} value={t.id}>
                                    {t.name} ({t.rate}%)
                                  </option>
                                ))}
                              </select>
                              <label style={{
                                display: "flex",
                                alignItems: "center",
                                gap: 4,
                                fontSize: 11,
                                color: "#374151",
                                cursor: "pointer",
                              }}>
                                <input
                                  type="checkbox"
                                  checked={addServiceChargeForm.isUpsell}
                                  onChange={(e) =>
                                    setAddServiceChargeForm((prev) => ({
                                      ...prev,
                                      isUpsell: e.target.checked,
                                    }))
                                  }
                                  style={{ accentColor: "#FF7A00" }}
                                />
                                Upsell
                              </label>
                            </div>
                            {basePrice > 0 && (
                              <div style={{ fontSize: 10, color: "#6B7280" }}>
                                Base price: {formatMoney(basePrice)}
                              </div>
                            )}
                            {showBelowBase && (
                              <input
                                type="text"
                                value={addServiceChargeForm.belowBasePriceReason}
                                onChange={(e) =>
                                  setAddServiceChargeForm((prev) => ({
                                    ...prev,
                                    belowBasePriceReason: e.target.value,
                                  }))
                                }
                                placeholder="Reason for price below base rate (required)"
                                style={{
                                  width: "100%",
                                  maxWidth: 360,
                                  padding: "6px 8px",
                                  border: "1px solid #FCD34D",
                                  borderRadius: 4,
                                  fontSize: 11,
                                  background: "#FFFBEB",
                                  boxSizing: "border-box",
                                }}
                              />
                            )}
                            <div style={{ fontSize: 10, color: "#64748b" }}>
                              Charge is applied to the invoice when you save the job.
                            </div>
                          </>
                        );
                      })()}
                      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                      <button
                        onClick={handleConfirmAddService}
                        disabled={!selectedNewService}
                        style={{
                          padding: "6px 12px",
                          background: selectedNewService ? "#10b981" : "#d1d5db",
                          border: "none",
                          borderRadius: 4,
                          color: "white",
                          fontSize: 12,
                          fontWeight: 500,
                          cursor: selectedNewService ? "pointer" : "not-allowed"
                        }}
                      >
                        Add & charge
                      </button>
                      <button
                        onClick={resetAddServicePanel}
                        style={{
                          padding: "6px 12px",
                          background: "#f3f4f6",
                          border: "1px solid #d1d5db",
                          borderRadius: 4,
                          color: "#374151",
                          fontSize: 12,
                          cursor: "pointer"
                        }}
                      >
                        Cancel
                      </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
              {job.delays && job.delays.length > 0 && (
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span style={{ color: "#4B4B4B", fontSize: 14 }}>Delays</span>
                  <span style={{ fontSize: 14, color: "#2E2E2E", fontWeight: 600 }}>{job.delays.length}</span>
                </div>
              )}
            </div>
            </div>

          {(isEditing || hasVisibleJobOptionalFields(job, user?.tier_level ?? user?.tierLevel)) && (
            <div style={JOB_MODAL_SECTION.card}>
              <h3 style={JOB_MODAL_SECTION.title}>
                Job notes (optional)
              </h3>
              {isEditing ? (
                <JobOptionalFieldsSection
                  mode="edit"
                  tier={user?.tier_level ?? user?.tierLevel ?? "tier1"}
                  values={readJobOptionalFields(editedJob, { trim: false })}
                  onChange={(patch) => setEditedJob((prev) => ({ ...prev, ...patch }))}
                  showTitle={false}
                />
              ) : (
                <div style={JOB_MODAL_SECTION.inset}>
                  <JobOptionalFieldsSection
                    mode="read"
                    values={job}
                    viewerTier={user?.tier_level ?? user?.tierLevel}
                    showTitle={false}
                  />
                </div>
              )}
            </div>
          )}

          {(isEditing || hasRequestedDelivery(job)) && (
            <div style={JOB_MODAL_SECTION.card}>
              <h3 style={JOB_MODAL_SECTION.title}>
                Requested delivery
              </h3>
              {isEditing ? (
                <JobRequestedDeliverySection
                  mode="edit"
                  values={editedJob}
                  onChange={(patch) => setEditedJob((prev) => ({ ...prev, ...patch }))}
                  showTitle={false}
                />
              ) : (
                <div style={JOB_MODAL_SECTION.inset}>
                  <JobRequestedDeliverySection mode="read" values={job} showTitle={false} />
                </div>
              )}
            </div>
          )}
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 12, minWidth: 0 }}>
            <div style={JOB_MODAL_SECTION.card}>
            <h3 style={JOB_MODAL_SECTION.title}>Pre-inspection</h3>
            {isEditing ? (
              <textarea
                className={TIER1_SECTION_INSET}
                value={editedJob.preInspection || editedJob.pre_inspection || ""}
                onChange={(e) => setEditedJob(prev => ({ ...prev, preInspection: e.target.value }))}
                style={{
                  width: "100%",
                  boxSizing: "border-box",
                  fontFamily: "inherit",
                  resize: "vertical",
                  ...JOB_MODAL_SECTION.inset,
                }}
                placeholder="Add pre-inspection notes..."
              />
            ) : (
              <p
                className={TIER1_SECTION_INSET}
                style={{
                margin: 0,
                ...JOB_MODAL_SECTION.inset,
                color: (job.preInspection || job.pre_inspection) ? "#2E2E2E" : "#9ca3af",
                fontStyle: (job.preInspection || job.pre_inspection) ? "normal" : "italic",
              }}>
                {job.preInspection || job.pre_inspection || "No pre-inspection notes"}
              </p>
            )}
            </div>

            {isTier1To4 && job?.id && (
              <JobLinkedOffersSection
                job={job}
                billingInvoice={billingData}
                reloadNonce={offersSectionNonce}
                layout="column"
                asSectionCard
                sectionCardStyle={JOB_MODAL_SECTION}
              />
            )}
          </div>
        </div>

        {(job?.below_base_price_reason || "").trim() ? (
          <div
            style={{
              marginBottom: 24,
              padding: "12px 14px",
              borderRadius: 8,
              border: "1px solid #FCD34D",
              background: "#FFFBEB",
              display: "flex",
              gap: 10,
              alignItems: "flex-start",
            }}
          >
            <FiAlertTriangle size={18} color="#D97706" style={{ flexShrink: 0, marginTop: 2 }} />
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 13, fontWeight: 600, color: "#92400E", marginBottom: 6 }}>
                Below base price — reason
              </div>
              <p style={{ margin: 0, fontSize: 13, color: "#78350F", lineHeight: 1.45, whiteSpace: "pre-wrap" }}>
                {(job.below_base_price_reason || "").trim()}
              </p>
            </div>
          </div>
        ) : null}

        {/* Stages - Organized by Type */}
        <div style={{ marginTop: 24 }}>
          <h3 style={{ marginBottom: 12, color: "#2E2E2E", fontSize: 16, fontWeight: 600 }}>
            Stages {isEditing && <span style={{ fontSize: 12, fontWeight: 400, color: "#6b7280" }}>(Filtered by expertise)</span>}
          </h3>

          {/* Pre-Job Steps */}
          {renderStageSection("📋 Pre-Job Steps", null, categorizedStages.preJob, "#0284c7", {
            forPrePostStep: true,
          })}

          {/* Service Steps */}
          {renderStageSection("🔧 Service Steps", null, categorizedStages.serviceStages, "#FF7A00", {
            groupByService: true,
          })}

          {/* Recheck Steps */}
          {renderStageSection("✅ Recheck Steps", null, categorizedStages.recheck, "#10b981", {
            forPrePostStep: true,
          })}

          {/* Reimage Steps */}
          {renderStageSection("🔄 Re-Image Steps", null, categorizedStages.reimage, "#8b5cf6", {
            sectionKind: "reimage",
            forReimageStep: true,
          })}

          {/* No stages message */}
          {(!editedJob.stages || editedJob.stages.length === 0) && (
            <div style={{
              padding: 16,
              textAlign: "center",
              color: "#9ca3af",
              background: "#f8fafc",
              borderRadius: 4,
              fontSize: 14
            }}>
              No stages defined for this job
            </div>
          )}
        </div>

        {(() => {
          const details =
            typeof editedJob.details === "string"
              ? (() => {
                  try {
                    return JSON.parse(editedJob.details);
                  } catch {
                    return {};
                  }
                })()
              : editedJob.details || {};
          const relocLog = Array.isArray(details.relocation_log) ? details.relocation_log : [];
          const relocStatus = editedJob.relocation_status || job.relocation_status || "at_parking";
          return (
            <div style={{ marginTop: 24 }}>
              <h3 style={{ marginBottom: 8, color: "#2E2E2E", fontSize: 16, fontWeight: 600 }}>
                Driver relocation
              </h3>
              <p style={{ margin: "0 0 8px 0", fontSize: 12, color: "#6b7280" }}>
                Status:{" "}
                <strong>
                  {relocStatus === "at_workshop"
                    ? "At Workshop"
                    : relocStatus === "back_to_parking"
                      ? "Back at Parking"
                      : "At Parking"}
                </strong>
                {editedJob.moved_to_workshop_at || job.moved_to_workshop_at
                  ? ` · To workshop: ${new Date(
                      editedJob.moved_to_workshop_at || job.moved_to_workshop_at
                    ).toLocaleString()}`
                  : ""}
                {editedJob.returned_to_parking_at || job.returned_to_parking_at
                  ? ` · To parking: ${new Date(
                      editedJob.returned_to_parking_at || job.returned_to_parking_at
                    ).toLocaleString()}`
                  : ""}
              </p>
              {relocLog.length > 0 ? (
                <div
                  style={{
                    border: "1px solid #E5E5E5",
                    borderRadius: 8,
                    overflow: "hidden",
                    maxHeight: 220,
                    overflowY: "auto",
                    background: "#FFFFFF",
                  }}
                >
                  <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
                    <thead>
                      <tr style={{ background: "#F8FAFC", textAlign: "left" }}>
                        <th style={{ padding: "8px 10px", fontWeight: 600 }}>When</th>
                        <th style={{ padding: "8px 10px", fontWeight: 600 }}>Action</th>
                        <th style={{ padding: "8px 10px", fontWeight: 600 }}>By</th>
                        <th style={{ padding: "8px 10px", fontWeight: 600 }}>From → To</th>
                      </tr>
                    </thead>
                    <tbody>
                      {[...relocLog].reverse().map((row, idx) => (
                        <tr key={`${row.at}-${idx}`} style={{ borderTop: "1px solid #E5E5E5" }}>
                          <td style={{ padding: "8px 10px", whiteSpace: "nowrap" }}>
                            {row.at ? new Date(row.at).toLocaleString() : "—"}
                          </td>
                          <td style={{ padding: "8px 10px" }}>{row.action || "—"}</td>
                          <td style={{ padding: "8px 10px" }}>{row.staff_name || "—"}</td>
                          <td style={{ padding: "8px 10px" }}>
                            {(row.from || "—") + " → " + (row.to || "—")}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p style={{ margin: 0, fontSize: 12, color: "#9ca3af" }}>
                  No driver relocation actions logged yet.
                </p>
              )}
            </div>
          );
        })()}

        {(() => {
          const assignmentHistory = editedJob.step_assignment_history || job.step_assignment_history || [];
          if (!assignmentHistory.length) return null;
          return (
            <div style={{ marginTop: 24 }}>
              <h3 style={{ marginBottom: 8, color: "#2E2E2E", fontSize: 16, fontWeight: 600 }}>
                Assignment change history
              </h3>
              <p style={{ margin: "0 0 12px 0", fontSize: 12, color: "#6b7280", lineHeight: 1.45 }}>
                Previous assignees are logged when a manager updates who is assigned to a workflow step (staff or group).
              </p>
              <div style={{
                border: "1px solid #E5E5E5",
                borderRadius: 8,
                overflow: "hidden",
                maxHeight: 280,
                overflowY: "auto",
                background: "#FFFFFF"
              }}>
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
                  <thead>
                    <tr style={{ background: "#F8FAFC", textAlign: "left" }}>
                      <th style={{ padding: "8px 10px", fontWeight: 600, color: "#374151" }}>When</th>
                      <th style={{ padding: "8px 10px", fontWeight: 600, color: "#374151" }}>Step</th>
                      <th style={{ padding: "8px 10px", fontWeight: 600, color: "#374151" }}>Previous assignee</th>
                      <th style={{ padding: "8px 10px", fontWeight: 600, color: "#374151" }}>New assignee</th>
                      <th style={{ padding: "8px 10px", fontWeight: 600, color: "#374151" }}>Changed by</th>
                    </tr>
                  </thead>
                  <tbody>
                    {assignmentHistory.map((row) => (
                      <tr key={row.id} style={{ borderTop: "1px solid #E5E5E5" }}>
                        <td style={{ padding: "8px 10px", color: "#374151", whiteSpace: "nowrap", verticalAlign: "top" }}>
                          {row.created_at ? new Date(row.created_at).toLocaleString() : "—"}
                        </td>
                        <td style={{ padding: "8px 10px", color: "#1A1A1A", verticalAlign: "top" }}>
                          {row.service_name
                            ? `${row.service_name} — ${row.step_name || ""}`
                            : (row.step_name || "—")}
                        </td>
                        <td style={{ padding: "8px 10px", color: "#9A3412", verticalAlign: "top" }}>
                          {row.previous_assignee_display || "—"}
                        </td>
                        <td style={{ padding: "8px 10px", color: "#047857", verticalAlign: "top" }}>
                          {row.new_assignee_display || "—"}
                        </td>
                        <td style={{ padding: "8px 10px", color: "#4B5563", verticalAlign: "top" }}>
                          {row.changed_by_name || "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          );
        })()}

        {/* Job Media Section */}
        <div style={{ marginTop: 24 }}>
          <div
            style={{
              border: "1px solid #E5E5E5",
              borderRadius: 8,
              overflow: "hidden",
              background: "#FFFFFF"
            }}
          >
            {/* Collapsible Header */}
            <button
              onClick={() => setIsMediaSectionExpanded(!isMediaSectionExpanded)}
              style={{
                width: "100%",
                padding: "12px 16px",
                background: "#F8FAFC",
                border: "none",
                borderBottom: isMediaSectionExpanded ? "1px solid #E5E5E5" : "none",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                cursor: "pointer",
                transition: "background 0.2s"
              }}
              onMouseEnter={(e) => e.currentTarget.style.background = "#F1F5F9"}
              onMouseLeave={(e) => e.currentTarget.style.background = "#F8FAFC"}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <FiImage size={18} color="#FF7A00" />
                <h3 style={{
                  margin: 0,
                  fontSize: 15,
                  fontWeight: 600,
                  color: "#2E2E2E"
                }}>
                  Job Photos & Videos
                </h3>
              </div>
              {isMediaSectionExpanded ? (
                <FiChevronUp size={18} color="#4B4B4B" />
              ) : (
                <FiChevronDown size={18} color="#4B4B4B" />
              )}
            </button>

            {/* Collapsible Content */}
            {isMediaSectionExpanded && (
              <div style={{ padding: "16px" }}>
                <JobMediaUpload
                  jobId={job.id}
                  tier="tier1"
                  showExisting={true}
                  readOnly={isTier7ReadOnly}
                  allowedStepTypes={['receiving', 'pre_inspection', 'ready_for_pickup', 'after_job']}
                  onUploadComplete={() => {
                    showSuccess("Success", "Media uploaded successfully!");
                  }}
                />
              </div>
            )}
          </div>
        </div>

        {/* Loading Overlay */}
        {(saving || refreshing) && (
          <div style={{
            position: "absolute",
            inset: 0,
            background: "rgba(255, 255, 255, 0.9)",
            display: "flex",
            flexDirection: "column",
            justifyContent: "center",
            alignItems: "center",
            gap: 12,
            borderRadius: 6,
            zIndex: 10
          }}>
            <div style={{
              width: 48,
              height: 48,
              border: "4px solid #FFF3E6",
              borderTop: "4px solid #FF7A00",
              borderRadius: "50%",
              animation: "spin 1s linear infinite"
            }} />
            <div style={{
              fontSize: 14,
              fontWeight: 600,
              color: "#FF7A00"
            }}>
              {saving ? "Saving changes..." : "Refreshing data..."}
            </div>
            <style>
              {`
                @keyframes spin {
                  0% { transform: rotate(0deg); }
                  100% { transform: rotate(360deg); }
                }
              `}
            </style>
          </div>
        )}
        </div>
      </div>

      {/* Payment Details Modal */}
      {showPaymentModal && (
        <div style={{
          position: "fixed",
          inset: 0,
          background: "rgba(0,0,0,0.5)",
          display: "flex",
          justifyContent: "center",
          alignItems: "center",
          zIndex: 2000,
          padding: 16
        }}>
          <div style={{
            background: "#FFFFFF",
            borderRadius: 8,
            width: "100%",
            maxWidth: 700,
            maxHeight: "90vh",
            overflow: "hidden",
            display: "flex",
            flexDirection: "column",
            boxShadow: "0 20px 50px rgba(0,0,0,0.2)"
          }}>
            <ModalHeader
              variant="gradient"
              gradient="linear-gradient(135deg, #10B981, #059669)"
              onBack={() => { setShowPaymentModal(false); setIsEditingPayment(false); }}
              icon={<FiDollarSign size={18} />}
              title={`Payment Details - ${job.job_code || job.human_code || `Job #${job.id}`}`}
              rightSlot={job?.id ? (
                <button
                  type="button"
                  onClick={handleDownloadInvoicePdf}
                  title={billingData ? "Download invoice PDF" : "Download proforma PDF"}
                  style={{
                    background: "rgba(255,255,255,0.2)",
                    border: "none",
                    color: "white",
                    padding: "6px 12px",
                    borderRadius: 6,
                    cursor: "pointer",
                    display: "flex",
                    alignItems: "center",
                    gap: 6,
                    fontSize: 12,
                    fontWeight: 500,
                  }}
                >
                  <FiDownload size={14} />
                  Download PDF
                </button>
              ) : null}
            />

            {/* Modal Content */}
            <div style={{ flex: 1, overflow: "auto", padding: 16 }}>
              {loadingBilling ? (
                <CrmSkeleton name="job-details-billing-modal" loading={true} layout="job-details-billing-modal">
                  <div style={{ minHeight: 240, width: "100%" }} />
                </CrmSkeleton>
              ) : !billingData ? (
                <div style={{ textAlign: "center", padding: 40 }}>
                  <FiAlertCircle size={48} color="#9CA3AF" />
                  <p style={{ color: "#6B7280", marginTop: 12, marginBottom: 8 }}>No billing record found for this job.</p>
                  <p style={{ color: "#9CA3AF", fontSize: 13, marginBottom: 20 }}>
                    This can happen if billing failed to save during job creation due to network issues.
                  </p>
                  <button
                    onClick={() => {
                      setShowPaymentModal(false);
                      handleOpenAddBillingModal();
                    }}
                    style={{
                      padding: "12px 24px",
                      background: "linear-gradient(135deg, #10B981, #059669)",
                      color: "white",
                      border: "none",
                      borderRadius: 8,
                      fontSize: 14,
                      fontWeight: 600,
                      cursor: "pointer",
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 8,
                      boxShadow: "0 4px 12px rgba(16, 185, 129, 0.3)",
                      transition: "all 0.2s ease"
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.transform = "translateY(-2px)";
                      e.currentTarget.style.boxShadow = "0 6px 16px rgba(16, 185, 129, 0.4)";
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.transform = "translateY(0)";
                      e.currentTarget.style.boxShadow = "0 4px 12px rgba(16, 185, 129, 0.3)";
                    }}
                  >
                    <FiCreditCard size={16} />
                    Add Payment Details
                  </button>
                </div>
              ) : (
                <div>
                  {/* Status & Summary */}
                  <div className="crm-job-details-stats-3col">
                    <div style={{
                      background: "#F9FAFB",
                      borderRadius: 8,
                      padding: 12,
                      textAlign: "center",
                      border: "1px solid #E5E7EB"
                    }}>
                      <div style={{ fontSize: 11, color: "#6B7280", marginBottom: 4 }}>Total Amount</div>
                      <div style={{ fontSize: 18, fontWeight: 700, color: "#1F2937" }}>
                        {formatMoney(parseFloat(billingData.total || 0))}
                      </div>
                    </div>
                    <div style={{
                      background: "#D1FAE5",
                      borderRadius: 8,
                      padding: 12,
                      textAlign: "center",
                      border: "1px solid #A7F3D0"
                    }}>
                      <div style={{ fontSize: 11, color: "#065F46", marginBottom: 4 }}>Paid</div>
                      <div style={{ fontSize: 18, fontWeight: 700, color: "#065F46" }}>
                        {formatMoney(parseFloat(billingData.totalPaid || 0))}
                      </div>
                    </div>
                    <div style={{
                      background: billingData.balanceDue > 0 ? "#FEF3C7" : "#D1FAE5",
                      borderRadius: 8,
                      padding: 12,
                      textAlign: "center",
                      border: `1px solid ${billingData.balanceDue > 0 ? "#FCD34D" : "#A7F3D0"}`
                    }}>
                      <div style={{ fontSize: 11, color: billingData.balanceDue > 0 ? "#92400E" : "#065F46", marginBottom: 4 }}>
                        Balance Due
                      </div>
                      <div style={{ fontSize: 18, fontWeight: 700, color: billingData.balanceDue > 0 ? "#92400E" : "#065F46" }}>
                        {formatMoney(parseFloat(billingData.balanceDue || 0))}
                      </div>
                    </div>
                  </div>

                  {/* Invoice Items */}
                  <div style={{
                    background: "#F9FAFB",
                    borderRadius: 8,
                    padding: 12,
                    marginBottom: 16,
                    border: "1px solid #E5E7EB"
                  }}>
                    <div style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      marginBottom: 10,
                      flexWrap: "wrap",
                      gap: 8
                    }}>
                      <div>
                        <h4 style={{ margin: 0, fontSize: 13, fontWeight: 600, color: "#374151" }}>
                          Invoice line items
                        </h4>
                        <div style={{ fontSize: 11, color: "#6B7280", marginTop: 2 }}>
                          {billingData.invoice_number || `INV-${String(billingData.id || "").padStart(6, "0")}`}
                          {(billingData.invoice_items || []).some((r) => r._reconstructed) && (
                            <span style={{ marginLeft: 8, color: "#B45309" }}>
                              (lines rebuilt from job services — stored rows were missing)
                            </span>
                          )}
                        </div>
                      </div>
                      <button
                        onClick={() => setIsEditingPayment(!isEditingPayment)}
                        style={{
                          padding: "4px 10px",
                          background: isEditingPayment ? "#EF4444" : "#3B82F6",
                          color: "white",
                          border: "none",
                          borderRadius: 4,
                          fontSize: 11,
                          fontWeight: 500,
                          cursor: "pointer",
                          display: "flex",
                          alignItems: "center",
                          gap: 4
                        }}
                      >
                        {isEditingPayment ? <><FiX size={10} /> Cancel</> : <><FiEdit size={10} /> Edit</>}
                      </button>
                    </div>

                    <div className={TIER1_TABLE_SCROLL} style={{ overflowX: "auto", WebkitOverflowScrolling: "touch", marginBottom: 4 }}>
                      <table style={{ width: "100%", minWidth: 720, fontSize: 12, borderCollapse: "collapse", tableLayout: "fixed" }}>
                        <thead>
                          <tr style={{ borderBottom: "2px solid #E5E7EB", background: "#FFEDD5" }}>
                            <th style={{ padding: "8px 6px", textAlign: "left", color: "#9A3412", width: 72, fontWeight: 600 }}>Type</th>
                            <th style={{ padding: "8px 6px", textAlign: "left", color: "#9A3412", fontWeight: 600 }}>Description</th>
                            <th style={{ padding: "8px 6px", textAlign: "center", color: "#9A3412", width: 44, fontWeight: 600 }}>Qty</th>
                            <th style={{ padding: "8px 6px", textAlign: "right", color: "#9A3412", width: 96, fontWeight: 600 }}>Price</th>
                            <th style={{ padding: "8px 6px", textAlign: "right", color: "#9A3412", width: 120, fontWeight: 600 }}>Tax</th>
                            <th style={{ padding: "8px 6px", textAlign: "right", color: "#9A3412", width: 64, fontWeight: 600 }}>Disc.</th>
                            <th style={{ padding: "8px 6px", textAlign: "right", color: "#9A3412", width: 100, fontWeight: 600 }}>Total</th>
                          </tr>
                        </thead>
                        <tbody>
                          {(billingData.invoice_items || []).map((item, idx) => {
                            const kind = classifyBillingLine(item);
                            const desc = formatBillingLineDescription(item, kind.label);
                            const taxCell = formatBillingTaxCell(item, kind.label);
                            return (
                              <tr key={item.id || idx} style={{ borderBottom: "1px solid #E5E7EB", background: idx % 2 ? "#FAFAFA" : "#FFFFFF" }}>
                                <td style={{ padding: "8px 6px", verticalAlign: "top" }}>
                                  <span style={{
                                    display: "inline-block",
                                    fontSize: 10,
                                    fontWeight: 600,
                                    padding: "2px 6px",
                                    borderRadius: 4,
                                    background: `${kind.color}18`,
                                    color: kind.color
                                  }}>
                                    {kind.label}
                                  </span>
                                </td>
                                <td style={{ padding: "8px 6px", color: "#374151", wordBreak: "break-word", verticalAlign: "top" }}>
                                  {desc}
                                </td>
                                <td style={{ padding: "8px 6px", textAlign: "center", color: "#1F2937", fontWeight: 600, verticalAlign: "top" }}>
                                  {item.qty != null ? item.qty : 1}
                                </td>
                                <td style={{ padding: "8px 6px", textAlign: "right", color: "#111827", fontWeight: 600, verticalAlign: "top" }}>
                                  {formatMoney(parseFloat(item.unit_price) || 0)}
                                </td>
                                <td style={{ padding: "8px 6px", textAlign: "right", color: "#4B5563", fontSize: 11, verticalAlign: "top" }}>
                                  {taxCell}
                                </td>
                                <td style={{ padding: "8px 6px", textAlign: "right", color: "#6B7280", verticalAlign: "top" }}>—</td>
                                <td style={{ padding: "8px 6px", textAlign: "right", color: "#111827", fontWeight: 700, verticalAlign: "top" }}>
                                  {formatMoney(parseFloat(item.line_total ?? item.unit_price) || 0)}
                                </td>
                              </tr>
                            );
                          })}
                          {(billingData.invoice_items || []).length === 0 && (
                            <tr>
                              <td colSpan={7} style={{ padding: 16, textAlign: "center", color: "#9CA3AF" }}>
                                No line items
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>

                    {/* Totals summary (outside scrollable table so always visible) */}
                    <div style={{ borderTop: "2px solid #E5E7EB", fontSize: 12, marginTop: 0 }}>
                      <div style={{ display: "flex", justifyContent: "space-between", padding: "8px 10px" }}>
                        <span style={{ fontWeight: 600, color: "#1F2937" }}>Subtotal</span>
                        <span style={{ fontWeight: 700, color: "#111827" }}>{formatMoney(parseFloat(billingData.subtotal || 0))}</span>
                      </div>
                      {parseFloat(billingData.tax || 0) > 0 && (
                        <div style={{ display: "flex", justifyContent: "space-between", padding: "4px 10px" }}>
                          <span style={{ color: "#6B7280" }}>Total tax (invoice)</span>
                          <span style={{ fontWeight: 600, color: "#111827" }}>{formatMoney(parseFloat(billingData.tax || 0))}</span>
                        </div>
                      )}
                      {parseFloat(billingData.discount_percent) > 0 && (
                        <div style={{ display: "flex", justifyContent: "space-between", padding: "4px 10px" }}>
                          <span style={{ color: "#92400E" }}>Invoice discount %</span>
                          <span style={{ fontWeight: 600, color: "#92400E" }}>{parseFloat(billingData.discount_percent)}%</span>
                        </div>
                      )}
                      <div style={{ display: "flex", justifyContent: "space-between", padding: "10px 10px", background: "#FFF7ED", borderRadius: 4, marginTop: 4 }}>
                        <span style={{ fontWeight: 700, color: "#EA580C", fontSize: 14 }}>Total</span>
                        <span style={{ fontWeight: 700, color: "#EA580C", fontSize: 14 }}>{formatMoney(parseFloat(billingData.total || 0))}</span>
                      </div>
                      <div style={{ display: "flex", justifyContent: "space-between", padding: "8px 10px" }}>
                        <span style={{ color: "#059669", fontWeight: 600 }}>Amount paid</span>
                        <span style={{ fontWeight: 700, color: "#047857" }}>{formatMoney(parseFloat(billingData.totalPaid || 0))}</span>
                      </div>
                      <div style={{
                        display: "flex", justifyContent: "space-between",
                        padding: "10px 10px",
                        background: billingData.balanceDue > 0 ? "#FEF2F2" : "#ECFDF5",
                        borderRadius: 4
                      }}>
                        <span style={{ fontWeight: 700, fontSize: 14, color: billingData.balanceDue > 0 ? "#B91C1C" : "#047857" }}>Balance due</span>
                        <span style={{ fontWeight: 700, fontSize: 14, color: billingData.balanceDue > 0 ? "#B91C1C" : "#047857" }}>{formatMoney(parseFloat(billingData.balanceDue || 0))}</span>
                      </div>
                    </div>

                    {/* Add Expense Form (when editing) */}
                    {isEditingPayment && (
                      <div style={{
                        marginTop: 12,
                        padding: 12,
                        background: "#FFFFFF",
                        borderRadius: 6,
                        border: "1px dashed #D1D5DB"
                      }}>
                        <div style={{ fontSize: 12, fontWeight: 600, color: "#374151", marginBottom: 8 }}>
                          Add New Expense
                        </div>
                        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                          <input
                            type="text"
                            placeholder="Expense name"
                            value={newExpense.name}
                            onChange={(e) => setNewExpense(prev => ({ ...prev, name: e.target.value }))}
                            style={{
                              flex: 1,
                              padding: "8px 10px",
                              border: "1px solid #D1D5DB",
                              borderRadius: 4,
                              fontSize: 12,
                              outline: "none"
                            }}
                          />
                          <div style={{ position: "relative", width: 100 }}>
                            <span style={{
                              position: "absolute",
                              left: 8,
                              top: "50%",
                              transform: "translateY(-50%)",
                              color: "#6B7280",
                              fontSize: 12
                            }}>{getCurrSym()}</span>
                            <input
                              type="number"
                              {...moneyNumericProps}
                              placeholder="0"
                              value={newExpense.amount}
                              onChange={(e) => setNewExpense(prev => ({ ...prev, amount: e.target.value }))}
                              min="0"
                              step="0.01"
                              style={{
                                width: "100%",
                                padding: "8px 10px 8px 22px",
                                border: "1px solid #D1D5DB",
                                borderRadius: 4,
                                fontSize: 12,
                                outline: "none",
                                boxSizing: "border-box"
                              }}
                            />
                          </div>
                          <button
                            onClick={handleAddExpense}
                            disabled={!newExpense.name || !newExpense.amount || savingPayment}
                            style={{
                              padding: "8px 14px",
                              background: newExpense.name && newExpense.amount ? "#10B981" : "#D1D5DB",
                              color: "white",
                              border: "none",
                              borderRadius: 4,
                              fontSize: 12,
                              fontWeight: 500,
                              cursor: newExpense.name && newExpense.amount ? "pointer" : "not-allowed",
                              display: "flex",
                              alignItems: "center",
                              gap: 4
                            }}
                          >
                            <FiPlus size={12} /> Add
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Payment History */}
                  <div style={{
                    background: "#F9FAFB",
                    borderRadius: 8,
                    padding: 12,
                    marginBottom: 16,
                    border: "1px solid #E5E7EB"
                  }}>
                    <h4 style={{ margin: "0 0 10px 0", fontSize: 13, fontWeight: 600, color: "#374151" }}>
                      Payment History
                    </h4>

                    {(billingData.payments || []).length > 0 ? (
                      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                        {billingData.payments.map((payment, idx) => (
                          <div
                            key={payment.id || idx}
                            style={{
                              display: "flex",
                              justifyContent: "space-between",
                              alignItems: "center",
                              padding: 10,
                              background: "#FFFFFF",
                              borderRadius: 6,
                              border: "1px solid #E5E7EB"
                            }}
                          >
                            <div>
                              <div style={{ fontWeight: 500, color: "#374151", fontSize: 13 }}>
                                {PAYMENT_METHODS.find(m => m.id === payment.method)?.icon || '💰'} {' '}
                                {PAYMENT_METHODS.find(m => m.id === payment.method)?.label || payment.method}
                              </div>
                              <div style={{ fontSize: 11, color: "#6B7280" }}>
                                {new Date(payment.captured_at).toLocaleDateString()} {new Date(payment.captured_at).toLocaleTimeString()}
                              </div>
                            </div>
                            <div style={{ fontWeight: 600, color: "#10B981", fontSize: 14 }}>
                              +{formatMoney(parseFloat(payment.amount || 0))}
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div style={{ textAlign: "center", padding: 16, color: "#9CA3AF", fontSize: 12 }}>
                        No payments recorded yet
                      </div>
                    )}
                  </div>

                  {/* Add Payment Section (if balance due) */}
                  {billingData.balanceDue > 0 && (
                    <div style={{
                      background: "#FFF7ED",
                      borderRadius: 8,
                      padding: 14,
                      border: "1px solid #FDBA74"
                    }}>
                      <h4 style={{ margin: "0 0 12px 0", fontSize: 13, fontWeight: 600, color: "#EA580C" }}>
                        Record New Payment
                      </h4>

                      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: 12 }}>
                        {PAYMENT_METHODS.map(method => (
                          <button
                            key={method.id}
                            type="button"
                            onClick={() => setNewPayment(prev => ({ ...prev, method: method.id }))}
                            style={{
                              padding: "8px 12px",
                              border: newPayment.method === method.id
                                ? "2px solid #EA580C"
                                : "1px solid #D1D5DB",
                              borderRadius: 6,
                              background: newPayment.method === method.id
                                ? "#FFF7ED"
                                : "#FFFFFF",
                              cursor: "pointer",
                              fontSize: 11,
                              fontWeight: newPayment.method === method.id ? 600 : 400,
                              display: "flex",
                              alignItems: "center",
                              gap: 4,
                              color: newPayment.method === method.id
                                ? "#EA580C"
                                : "#374151"
                            }}
                          >
                            <span>{method.icon}</span> {method.label}
                          </button>
                        ))}
                      </div>

                      <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
                        <div style={{ position: "relative", flex: 1 }}>
                          <span style={{
                            position: "absolute",
                            left: 12,
                            top: "50%",
                            transform: "translateY(-50%)",
                            color: "#6B7280",
                            fontSize: 14,
                            fontWeight: 500
                          }}>{getCurrSym()}</span>
                          <input
                            type="number"
                            {...moneyNumericProps}
                            placeholder={`Max: ${formatMoney(billingData.balanceDue)}`}
                            value={newPayment.amount}
                            onChange={(e) => setNewPayment(prev => ({ ...prev, amount: e.target.value }))}
                            max={billingData.balanceDue}
                            min="0"
                            step="0.01"
                            style={{
                              width: "100%",
                              padding: "10px 12px 10px 28px",
                              border: "1px solid #D1D5DB",
                              borderRadius: 6,
                              fontSize: 14,
                              fontWeight: 500,
                              outline: "none",
                              boxSizing: "border-box"
                            }}
                          />
                        </div>
                        <button
                          onClick={handleAddPayment}
                          disabled={!newPayment.amount || parseFloat(newPayment.amount) <= 0 || savingPayment}
                          style={{
                            padding: "10px 20px",
                            background: newPayment.amount && parseFloat(newPayment.amount) > 0
                              ? "linear-gradient(135deg, #10B981, #059669)"
                              : "#D1D5DB",
                            color: "white",
                            border: "none",
                            borderRadius: 6,
                            fontSize: 13,
                            fontWeight: 600,
                            cursor: newPayment.amount && parseFloat(newPayment.amount) > 0
                              ? "pointer"
                              : "not-allowed",
                            display: "flex",
                            alignItems: "center",
                            gap: 6
                          }}
                        >
                          {savingPayment ? "Processing..." : (
                            <>
                              <FiCheck size={14} /> Record Payment
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Fully Paid Badge */}
                  {billingData.balanceDue === 0 && billingData.totalPaid > 0 && (
                    <div style={{
                      background: "#D1FAE5",
                      borderRadius: 8,
                      padding: 16,
                      textAlign: "center",
                      border: "1px solid #A7F3D0"
                    }}>
                      <FiCheck size={24} color="#065F46" />
                      <div style={{ fontWeight: 600, color: "#065F46", marginTop: 8 }}>
                        Fully Paid
                      </div>
                      <div style={{ fontSize: 12, color: "#047857" }}>
                        Total Paid: {formatMoney(parseFloat(billingData.totalPaid))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="crm-modal-footer" style={{ padding: "12px 18px" }}>
              <button
                onClick={() => { setShowPaymentModal(false); setIsEditingPayment(false); }}
                style={{
                  padding: "8px 16px",
                  background: "#6B7280",
                  color: "white",
                  border: "none",
                  borderRadius: 6,
                  fontSize: 13,
                  fontWeight: 500,
                  cursor: "pointer"
                }}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add Billing Modal for jobs without billing */}
      {showAddBillingModal && (
        <PaymentBillingModal
          isOpen={showAddBillingModal}
          onClose={() => setShowAddBillingModal(false)}
          onConfirm={handleAddBillingForJob}
          customer={{
            name: job.customer_name,
            phone: job.customer_mobile
          }}
          vehicle={{
            model: job.vehicle?.split('(')[0]?.trim() || job.vehicle,
            plate: job.vehicle?.match(/\(([^)]+)\)/)?.[1]?.split(' - ')[0] || ''
          }}
          services={services.map(s => ({ id: s.id, name: s.name }))}
          servicesWithPrices={servicesWithPrices}
          mode="create"
          locationId={job?.location_id}
        />
      )}

      {/* Original Job Details Modal */}
      {showOriginalJobModal && originalJob && (
        <div style={{
          position: "fixed",
          inset: 0,
          background: "rgba(0,0,0,0.5)",
          display: "flex",
          justifyContent: "center",
          alignItems: "center",
          zIndex: 1100,
          padding: 16
        }}>
          <div style={{
            background: "#FFFFFF",
            borderRadius: 8,
            padding: 20,
            width: "min(95vw, 1200px)",
            maxHeight: "90vh",
            overflowY: "auto",
            boxShadow: "0 8px 32px rgba(0,0,0,0.12)",
            position: "relative"
          }}>
            <ModalHeader
              variant="bordered"
              onBack={() => setShowOriginalJobModal(false)}
              title="📋 Original Job Details"
              subtitle="Reference job for this reimage"
              containerStyle={{
                marginBottom: 16,
                paddingBottom: 12,
                borderBottom: "2px solid #FF7A00",
                paddingLeft: 0,
                paddingRight: 0,
                paddingTop: 0,
              }}
            />

            {/* Job Basic Info */}
            <div style={{
              background: "#FFF3E6",
              borderRadius: 8,
              padding: 16,
              marginBottom: 16,
              border: `2px solid #FF7A00`
            }}>
              <div style={{
                fontSize: 18,
                fontWeight: 700,
                color: "#1A1A1A",
                marginBottom: 12
              }}>
                {getJobDisplayLabel(originalJob)} — {getJobCustomerName(originalJob)}
              </div>
              <div className="crm-job-details-two-col" style={{ gap: 12, fontSize: 14, marginBottom: 0 }}>
                <div>
                  <span style={{ color: "#4B4B4B", fontWeight: 600, fontSize: 12 }}>Vehicle:</span>
                  <div style={{ marginTop: 4, color: "#1A1A1A", fontWeight: 500 }}>
                    {originalJob.vehicle}
                  </div>
                </div>
                <div>
                  <span style={{ color: "#4B4B4B", fontWeight: 600, fontSize: 12 }}>Bay:</span>
                  <div style={{ marginTop: 4, color: "#1A1A1A", fontWeight: 500 }}>
                    {originalJob.bay || 'Not assigned'}
                  </div>
                </div>
                <div>
                  <span style={{ color: "#4B4B4B", fontWeight: 600, fontSize: 12 }}>Status:</span>
                  <div style={{ marginTop: 4 }}>
                    <span style={{
                      padding: "4px 10px",
                      borderRadius: 12,
                      background: originalJob.status === "Completed" ? "#DEF7EC" :
                        originalJob.status === "In Progress" ? "#DBEAFE" :
                          originalJob.status === "Ready" ? "#FEF3C7" :
                            originalJob.status === "Delayed" ? "#FEE2E2" : "#F3F4F6",
                      color: originalJob.status === "Completed" ? "#03543F" :
                        originalJob.status === "In Progress" ? "#1E40AF" :
                          originalJob.status === "Ready" ? "#92400E" :
                            originalJob.status === "Delayed" ? "#991B1B" : "#4B5563",
                      fontSize: 12,
                      fontWeight: 600,
                      display: "inline-block"
                    }}>
                      {formatJobStatusLabel(originalJob.status)}
                    </span>
                  </div>
                </div>
                <div>
                  <span style={{ color: "#4B4B4B", fontWeight: 600, fontSize: 12 }}>Services:</span>
                  <div style={{ marginTop: 4, color: "#1A1A1A", fontWeight: 500 }}>
                    {(originalJob.services || []).length} service(s)
                  </div>
                </div>
              </div>
            </div>

            {/* Pre-Inspection */}
            {originalJob.pre_inspection && (
              <div style={{
                background: "#F9F9F9",
                borderRadius: 6,
                padding: 12,
                marginBottom: 16,
                border: `1px solid #E5E5E5`
              }}>
                <h4 style={{
                  margin: "0 0 8px 0",
                  fontSize: 13,
                  fontWeight: 600,
                  color: "#1A1A1A",
                  display: "flex",
                  alignItems: "center",
                  gap: 6
                }}>
                  📝 Pre-Inspection Notes
                </h4>
                <p style={{ margin: 0, fontSize: 12, color: "#4B4B4B", lineHeight: 1.6 }}>
                  {originalJob.pre_inspection}
                </p>
              </div>
            )}

            {/* Stages Section */}
            <div style={{ marginTop: 16 }}>
              <h3 style={{
                margin: "0 0 12px 0",
                fontSize: 16,
                fontWeight: 700,
                color: "#1A1A1A",
                display: "flex",
                alignItems: "center",
                gap: 8
              }}>
                <FiUser size={16} color="#FF7A00" />
                Staff Assignments
              </h3>

              {/* Pre-Job Steps */}
              {originalJob.stages && originalJob.stages.filter(isJobLevelPreJobStage).length > 0 && (
                  <div style={{
                    background: "#FFF3E6",
                    borderRadius: 6,
                    padding: 12,
                    marginBottom: 12,
                    border: `1px solid #FF7A00`
                  }}>
                    <h4 style={{
                      margin: "0 0 10px 0",
                      fontSize: 13,
                      fontWeight: 700,
                      color: "#1A1A1A",
                      display: "flex",
                      alignItems: "center",
                      gap: 6
                    }}>
                      📋 Pre-Job Steps
                    </h4>
                    <div style={{ display: "grid", gap: 6 }}>
                      {originalJob.stages.filter(isJobLevelPreJobStage).map((stage, idx) => (
                        <div key={idx} style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          padding: "10px 12px",
                          background: "#FFFFFF",
                          borderRadius: 6,
                          border: `1px solid #E5E5E5`,
                          transition: "all 0.2s"
                        }}
                          onMouseEnter={(e) => {
                            e.currentTarget.style.borderColor = "#FF7A00";
                            e.currentTarget.style.boxShadow = "0 2px 4px rgba(255, 122, 0, 0.1)";
                          }}
                          onMouseLeave={(e) => {
                            e.currentTarget.style.borderColor = "#E5E5E5";
                            e.currentTarget.style.boxShadow = "none";
                          }}
                        >
                          <span style={{ fontSize: 13, color: "#1A1A1A", fontWeight: 500 }}>
                            {stage.name}
                          </span>
                          <span style={{
                            display: "flex",
                            alignItems: "center",
                            gap: 6,
                            fontSize: 12,
                            color: "#4B4B4B",
                            fontWeight: 500
                          }}>
                            <FiUser size={14} color="#FF7A00" />
                            {renderStageAssigneeLabel(stage.staffId)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

              {/* Service Steps */}
              {(() => {
                const originalServiceStages = (originalJob.stages || []).filter(isServiceWorkStage);
                if (originalServiceStages.length === 0) return null;

                const originalServiceGroups = groupServiceStages(
                  originalServiceStages,
                  serviceCatalogLists,
                  originalJob.services || []
                );
                const showOriginalServiceHeadings = originalServiceGroups.length > 1;

                const renderOriginalServiceStageRow = (stage, idx, stripServicePrefix) => (
                  <div
                    key={`${stage.name || "step"}-${idx}`}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      padding: "10px 12px",
                      background: "#FFFFFF",
                      borderRadius: 6,
                      border: "1px solid #E5E5E5",
                      transition: "all 0.2s",
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.borderColor = "#FF7A00";
                      e.currentTarget.style.boxShadow = "0 2px 4px rgba(255, 122, 0, 0.1)";
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.borderColor = "#E5E5E5";
                      e.currentTarget.style.boxShadow = "none";
                    }}
                  >
                    <span style={{ fontSize: 13, color: "#1A1A1A", fontWeight: 500 }}>
                      {getServiceStageDisplayName(stage, stripServicePrefix)}
                    </span>
                    <span style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 6,
                      fontSize: 12,
                      color: "#4B4B4B",
                      fontWeight: 500,
                    }}>
                      <FiUser size={14} color="#FF7A00" />
                      {renderStageAssigneeLabel(stage.staffId)}
                    </span>
                  </div>
                );

                return (
                  <div style={{
                    background: "#FFF3E6",
                    borderRadius: 6,
                    padding: 12,
                    marginBottom: 12,
                    border: "1px solid #FF7A00",
                  }}>
                    <h4 style={{
                      margin: "0 0 10px 0",
                      fontSize: 13,
                      fontWeight: 700,
                      color: "#1A1A1A",
                      display: "flex",
                      alignItems: "center",
                      gap: 6,
                    }}>
                      🔧 Service Steps
                    </h4>
                    {showOriginalServiceHeadings ? (
                      <div style={{ display: "grid", gap: 12 }}>
                        {originalServiceGroups.map((group) => (
                          <div key={group.key}>
                            <div style={{
                              fontSize: 12,
                              fontWeight: 700,
                              color: "#C2410C",
                              textTransform: "uppercase",
                              letterSpacing: "0.03em",
                              paddingBottom: 4,
                              borderBottom: "1px solid #FF7A0040",
                            }}>
                              {group.serviceName}
                            </div>
                            <div style={{ display: "grid", gap: 6, marginTop: 8 }}>
                              {group.stages.map((stage, idx) =>
                                renderOriginalServiceStageRow(stage, idx, true)
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div style={{ display: "grid", gap: 6 }}>
                        {originalServiceStages.map((stage, idx) =>
                          renderOriginalServiceStageRow(stage, idx, false)
                        )}
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* Recheck Steps */}
              {originalJob.stages && originalJob.stages.filter(isJobLevelRecheckStage).length > 0 && (
                  <div style={{
                    background: "#FFF3E6",
                    borderRadius: 6,
                    padding: 12,
                    marginBottom: 12,
                    border: `1px solid #FF7A00`
                  }}>
                    <h4 style={{
                      margin: "0 0 10px 0",
                      fontSize: 13,
                      fontWeight: 700,
                      color: "#1A1A1A",
                      display: "flex",
                      alignItems: "center",
                      gap: 6
                    }}>
                      ✅ Recheck Steps
                    </h4>
                    <div style={{ display: "grid", gap: 6 }}>
                      {originalJob.stages.filter(isJobLevelRecheckStage).map((stage, idx) => (
                        <div key={idx} style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          padding: "10px 12px",
                          background: "#FFFFFF",
                          borderRadius: 6,
                          border: `1px solid #E5E5E5`,
                          transition: "all 0.2s"
                        }}
                          onMouseEnter={(e) => {
                            e.currentTarget.style.borderColor = "#FF7A00";
                            e.currentTarget.style.boxShadow = "0 2px 4px rgba(255, 122, 0, 0.1)";
                          }}
                          onMouseLeave={(e) => {
                            e.currentTarget.style.borderColor = "#E5E5E5";
                            e.currentTarget.style.boxShadow = "none";
                          }}
                        >
                          <span style={{ fontSize: 13, color: "#1A1A1A", fontWeight: 500 }}>
                            {stage.name}
                          </span>
                          <span style={{
                            display: "flex",
                            alignItems: "center",
                            gap: 6,
                            fontSize: 12,
                            color: "#4B4B4B",
                            fontWeight: 500
                          }}>
                            <FiUser size={14} color="#FF7A00" />
                            {renderStageAssigneeLabel(stage.staffId)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

              {/* Reimage Steps */}
              {originalJob.stages && originalJob.stages.filter(isJobLevelReimageStage).length > 0 && (
                  <div style={{
                    background: "#FFF3E6",
                    borderRadius: 6,
                    padding: 12,
                    marginBottom: 12,
                    border: `1px solid #FF7A00`
                  }}>
                    <h4 style={{
                      margin: "0 0 10px 0",
                      fontSize: 13,
                      fontWeight: 700,
                      color: "#1A1A1A",
                      display: "flex",
                      alignItems: "center",
                      gap: 6
                    }}>
                      🔄 Re-Image Steps
                    </h4>
                    <div style={{ display: "grid", gap: 6 }}>
                      {originalJob.stages.filter(isJobLevelReimageStage).map((stage, idx) => (
                        <div key={idx} style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          padding: "10px 12px",
                          background: "#FFFFFF",
                          borderRadius: 6,
                          border: `1px solid #E5E5E5`,
                          transition: "all 0.2s"
                        }}
                          onMouseEnter={(e) => {
                            e.currentTarget.style.borderColor = "#FF7A00";
                            e.currentTarget.style.boxShadow = "0 2px 4px rgba(255, 122, 0, 0.1)";
                          }}
                          onMouseLeave={(e) => {
                            e.currentTarget.style.borderColor = "#E5E5E5";
                            e.currentTarget.style.boxShadow = "none";
                          }}
                        >
                          <span style={{ fontSize: 13, color: "#1A1A1A", fontWeight: 500 }}>
                            {stage.name}
                          </span>
                          <span style={{
                            display: "flex",
                            alignItems: "center",
                            gap: 6,
                            fontSize: 12,
                            color: "#4B4B4B",
                            fontWeight: 500
                          }}>
                            <FiUser size={14} color="#FF7A00" />
                            {renderStageAssigneeLabel(stage.staffId)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
            </div>

            {/* Services List */}
            {originalJob.services && originalJob.services.length > 0 && (
              <div style={{ marginTop: 16 }}>
                <h3 style={{
                  margin: "0 0 12px 0",
                  fontSize: 16,
                  fontWeight: 700,
                  color: "#1A1A1A",
                  display: "flex",
                  alignItems: "center",
                  gap: 8
                }}>
                  🔧 Services
                </h3>
                <div style={{
                  background: "#F9F9F9",
                  borderRadius: 6,
                  padding: 12,
                  border: `1px solid #E5E5E5`
                }}>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                    {originalJob.services.map((service, idx) => {
                      const serviceName = typeof service === 'object' ? service.name : service;
                      const serviceObj = allServices.find(s =>
                        String(s.id) === String(typeof service === 'object' ? service.id : service) ||
                        s.name === serviceName
                      );
                      return (
                        <div
                          key={idx}
                          style={{
                            padding: "8px 12px",
                            background: "#FFFFFF",
                            borderRadius: 6,
                            border: `1px solid #FF7A00`,
                            fontSize: 12,
                            fontWeight: 600,
                            color: "#1A1A1A"
                          }}
                        >
                          {serviceObj ? serviceObj.name : serviceName}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {/* Reimage Description if exists */}
            {originalJob.reimage_description && (
              <div style={{
                background: "#FEF2F2",
                borderRadius: 6,
                padding: 12,
                marginTop: 16,
                border: "1px solid #FECACA"
              }}>
                <h4 style={{
                  margin: "0 0 8px 0",
                  fontSize: 13,
                  fontWeight: 600,
                  color: "#991B1B",
                  display: "flex",
                  alignItems: "center",
                  gap: 6
                }}>
                  ⚠️ Re-Image Reason
                </h4>
                <p style={{ margin: 0, fontSize: 12, color: "#7F1D1D", lineHeight: 1.6 }}>
                  {originalJob.reimage_description}
                </p>
              </div>
            )}

            <div className="crm-modal-footer" style={{ marginTop: 20, paddingTop: 16 }}>
              <button
                onClick={() => setShowOriginalJobModal(false)}
                style={{
                  padding: "10px 20px",
                  background: "#FF7A00",
                  color: "white",
                  border: "none",
                  borderRadius: 6,
                  fontSize: 14,
                  fontWeight: 600,
                  cursor: "pointer",
                  transition: "all 0.2s",
                  display: "flex",
                  alignItems: "center",
                  gap: 6,
                  boxShadow: "0 2px 4px rgba(255, 122, 0, 0.2)"
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.background = "#E56B00";
                  e.currentTarget.style.boxShadow = "0 4px 8px rgba(255, 122, 0, 0.3)";
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.background = "#FF7A00";
                  e.currentTarget.style.boxShadow = "0 2px 4px rgba(255, 122, 0, 0.2)";
                }}
              >
                <FiX size={16} />
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Grant offer to customer modal (tier 1–4) */}
      {showGrantOfferModal && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0,0,0,0.5)",
            display: "flex",
            justifyContent: "center",
            alignItems: "center",
            zIndex: 2000,
            padding: 16
          }}
          onClick={() => setShowGrantOfferModal(false)}
        >
          <div
            style={{
              background: "#FFFFFF",
              borderRadius: 8,
              width: "100%",
              maxWidth: 420,
              padding: 0,
              overflow: "hidden",
              boxShadow: "0 20px 50px rgba(0,0,0,0.2)"
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="crm-modal-header">
              <div className="crm-modal-header-center">
                <h2>Grant offer to customer</h2>
              </div>
              <button type="button" className="crm-modal-close" onClick={() => setShowGrantOfferModal(false)} aria-label="Close">
                <FiX />
              </button>
            </div>
            <div style={{ padding: "0 20px 20px" }}>
            <p style={{ margin: "0 0 12px 0", fontSize: 13, color: "#4B4B4B" }}>
              Give this customer an offer they can use on their next visit (e.g. free car wash).
            </p>
            {loadingGrantOffers ? (
              <CrmSkeleton name="job-details-grant-offers" loading={true} layout="job-details-grant-offers">
                <div style={{ minHeight: 120, width: "100%" }} />
              </CrmSkeleton>
            ) : (
              <>
                <label style={{ display: "block", marginBottom: 6, fontSize: 13, fontWeight: 600, color: "#1A1A1A" }}>
                  Select offer
                </label>
                <select
                  value={selectedGrantOfferId}
                  onChange={(e) => setSelectedGrantOfferId(e.target.value)}
                  style={{
                    width: "100%",
                    padding: "8px 12px",
                    borderRadius: 6,
                    border: "1px solid #E5E5E5",
                    fontSize: 14,
                    marginBottom: 12
                  }}
                >
                  <option value="">Choose an offer</option>
                  {grantOfferList.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name} {o.offer_type === "free_service" && o.service_name ? `(${o.service_name})` : ""}
                      {o.offer_type === "discount_percent" && o.discount_value != null ? ` (${o.discount_value}%)` : ""}
                      {o.offer_type === "discount_fixed" && o.discount_value != null ? ` (${formatMoney(o.discount_value)})` : ""}
                    </option>
                  ))}
                </select>
                <label style={{ display: "block", marginBottom: 6, fontSize: 13, fontWeight: 600, color: "#1A1A1A" }}>
                  Quantity
                </label>
                <input
                  type="number"
                  min={1}
                  value={grantOfferQuantity}
                  onChange={(e) => {
                    const val = parseInt(e.target.value, 10);
                    setGrantOfferQuantity(isNaN(val) || val < 1 ? 1 : val);
                  }}
                  style={{
                    width: "100%",
                    padding: "8px 12px",
                    borderRadius: 6,
                    border: "1px solid #E5E5E5",
                    fontSize: 14,
                    marginBottom: 16,
                    boxSizing: "border-box"
                  }}
                />
                <div className="crm-modal-footer" style={{ gap: 8, marginTop: 16, padding: "12px 0 0" }}>
                  <button
                    type="button"
                    onClick={() => setShowGrantOfferModal(false)}
                    style={{
                      padding: "8px 16px",
                      background: "#F3F4F6",
                      color: "#374151",
                      border: "none",
                      borderRadius: 6,
                      cursor: "pointer",
                      fontSize: 14
                    }}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={!selectedGrantOfferId || grantingOffer}
                    onClick={handleGrantOfferToCustomer}
                    style={{
                      padding: "8px 16px",
                      background: selectedGrantOfferId && !grantingOffer ? "#FF7A00" : "#D1D5DB",
                      color: "white",
                      border: "none",
                      borderRadius: 6,
                      cursor: selectedGrantOfferId && !grantingOffer ? "pointer" : "not-allowed",
                      fontSize: 14
                    }}
                  >
                    {grantingOffer ? "Granting…" : "Grant offer"}
                  </button>
                </div>
              </>
            )}
            </div>
          </div>
        </div>
      )}

      {/* Refund Modal */}
      {showRefundModal && (
        <div style={{
          position: "fixed",
          inset: 0,
          background: "rgba(0,0,0,0.5)",
          display: "flex",
          justifyContent: "center",
          alignItems: "center",
          zIndex: 2000,
          padding: 16
        }}>
          <div style={{
            background: "#FFFFFF",
            borderRadius: 8,
            width: "100%",
            maxWidth: 550,
            maxHeight: "90vh",
            overflow: "hidden",
            display: "flex",
            flexDirection: "column",
            boxShadow: "0 20px 50px rgba(0,0,0,0.2)"
          }}>
            <ModalHeader
              variant="gradient"
              gradient="linear-gradient(135deg, #EF4444, #DC2626)"
              onBack={() => {
                setShowRefundModal(false);
                setRefundAmount('');
                setRefundReason('');
                setRefundMethod('cash');
              }}
              icon={<FiRotateCcw size={18} />}
              title={
                isZeroAdvanceCancellationFlow(refundBillingInfo)
                  ? `Cancel Job - ${job.job_code || job.human_code || `Job #${job.id}`}`
                  : `Refund Job - ${job.job_code || job.human_code || `Job #${job.id}`}`
              }
            />

            {/* Modal Content */}
            <div style={{ flex: 1, overflow: "auto", padding: 16 }}>
              {loadingRefundInfo ? (
                <CrmSkeleton name="job-details-refund-billing" loading={true} layout="job-details-refund-billing">
                  <div style={{ minHeight: 220, width: "100%" }} />
                </CrmSkeleton>
              ) : !refundBillingInfo || !refundBillingInfo.billing ? (
                <div style={{ textAlign: "center", padding: 40 }}>
                  <FiAlertCircle size={48} color="#EF4444" />
                  <p style={{ color: "#6B7280", marginTop: 12 }}>
                    No billing record found for this job. Cannot process refund.
                  </p>
                </div>
              ) : isZeroAdvanceCancellationFlow(refundBillingInfo) ? (
                <div>
                  <div style={{
                    background: "#FEF3C7",
                    borderRadius: 8,
                    padding: 16,
                    marginBottom: 16,
                    border: "1px solid #FCD34D",
                    textAlign: "center"
                  }}>
                    <FiAlertCircle size={32} color="#D97706" />
                    <p style={{ color: "#92400E", marginTop: 12, fontSize: 14, fontWeight: 500 }}>
                      This job has no advance payment. Cancelling the job will mark it as Cancelled.
                    </p>
                  </div>

                  <div style={{
                    background: "#FEF2F2",
                    borderRadius: 8,
                    padding: 16,
                    border: "1px solid #FECACA"
                  }}>
                    <h4 style={{ margin: "0 0 16px 0", fontSize: 14, fontWeight: 600, color: "#991B1B" }}>
                      Cancel Job
                    </h4>

                    <div style={{ marginBottom: 16 }}>
                      <label style={{
                        display: "block",
                        fontSize: 13,
                        fontWeight: 600,
                        color: "#374151",
                        marginBottom: 6
                      }}>
                        Reason for Cancellation *
                      </label>
                      <textarea
                        value={refundReason}
                        onChange={(e) => setRefundReason(e.target.value)}
                        placeholder="Enter reason for cancellation (required)"
                        style={{
                          width: "100%",
                          padding: "10px 12px",
                          border: "1px solid #D1D5DB",
                          borderRadius: 6,
                          fontSize: 13,
                          minHeight: 80,
                          resize: "vertical",
                          outline: "none",
                          fontFamily: "inherit",
                          boxSizing: "border-box"
                        }}
                      />
                    </div>

                    <button
                      onClick={handleProcessRefund}
                      disabled={processingRefund || !refundReason.trim()}
                      style={{
                        width: "100%",
                        padding: "12px 20px",
                        background: processingRefund || !refundReason.trim()
                          ? "#D1D5DB"
                          : "linear-gradient(135deg, #EF4444, #DC2626)",
                        color: "white",
                        border: "none",
                        borderRadius: 6,
                        fontSize: 14,
                        fontWeight: 600,
                        cursor: processingRefund || !refundReason.trim() ? "not-allowed" : "pointer",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        gap: 8
                      }}
                    >
                      {processingRefund ? (
                        "Processing..."
                      ) : (
                        <>
                          <FiRotateCcw size={16} />
                          Cancel Job
                        </>
                      )}
                    </button>
                  </div>
                </div>
              ) : refundBillingInfo.billing.refundable_amount <= 0 ? (
                <div style={{ textAlign: "center", padding: 40 }}>
                  <FiAlertCircle size={48} color="#F59E0B" />
                  <p style={{ color: "#6B7280", marginTop: 12 }}>
                    No refundable amount available. The job may have already been fully refunded.
                  </p>
                  {refundBillingInfo.existing_refunds?.length > 0 && (
                    <div style={{ marginTop: 16, textAlign: "left" }}>
                      <h4 style={{ fontSize: 14, fontWeight: 600, color: "#374151", marginBottom: 8 }}>
                        Previous Refunds:
                      </h4>
                      {refundBillingInfo.existing_refunds.map((refund, idx) => (
                        <div key={idx} style={{
                          padding: 10,
                          background: "#FEE2E2",
                          borderRadius: 6,
                          marginBottom: 6,
                          fontSize: 13
                        }}>
                          <span style={{ fontWeight: 600, color: "#991B1B" }}>
                            {formatMoney(parseFloat(refund.refund_amount))}
                          </span>
                          <span style={{ color: "#6B7280", marginLeft: 8 }}>
                            on {new Date(refund.refund_date).toLocaleDateString()}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <div>
                  {/* Billing Summary */}
                  <div className="crm-job-details-stats-3col">
                    <div style={{
                      background: "#F9FAFB",
                      borderRadius: 8,
                      padding: 12,
                      textAlign: "center",
                      border: "1px solid #E5E7EB"
                    }}>
                      <div style={{ fontSize: 11, color: "#6B7280", marginBottom: 4 }}>Total Amount</div>
                      <div style={{ fontSize: 16, fontWeight: 700, color: "#1F2937" }}>
                        {formatMoney(parseFloat(refundBillingInfo.billing.total_amount || 0))}
                      </div>
                    </div>
                    <div style={{
                      background: "#D1FAE5",
                      borderRadius: 8,
                      padding: 12,
                      textAlign: "center",
                      border: "1px solid #A7F3D0"
                    }}>
                      <div style={{ fontSize: 11, color: "#065F46", marginBottom: 4 }}>Total Paid</div>
                      <div style={{ fontSize: 16, fontWeight: 700, color: "#065F46" }}>
                        {formatMoney(parseFloat(refundBillingInfo.billing.total_paid || 0))}
                      </div>
                    </div>
                    <div style={{
                      background: "#FEF3C7",
                      borderRadius: 8,
                      padding: 12,
                      textAlign: "center",
                      border: "1px solid #FCD34D"
                    }}>
                      <div style={{ fontSize: 11, color: "#92400E", marginBottom: 4 }}>Refundable</div>
                      <div style={{ fontSize: 16, fontWeight: 700, color: "#92400E" }}>
                        {formatMoney(parseFloat(refundBillingInfo.billing.refundable_amount || 0))}
                      </div>
                    </div>
                  </div>

                  {/* Already Refunded */}
                  {refundBillingInfo.billing.total_refunded > 0 && (
                    <div style={{
                      background: "#FEE2E2",
                      borderRadius: 8,
                      padding: 12,
                      marginBottom: 16,
                      border: "1px solid #FECACA"
                    }}>
                      <div style={{ fontSize: 12, color: "#991B1B", fontWeight: 600 }}>
                        Already Refunded: {formatMoney(parseFloat(refundBillingInfo.billing.total_refunded))}
                      </div>
                    </div>
                  )}

                  {/* Refund Form */}
                  <div style={{
                    background: "#FEF2F2",
                    borderRadius: 8,
                    padding: 16,
                    border: "1px solid #FECACA"
                  }}>
                    <h4 style={{ margin: "0 0 16px 0", fontSize: 14, fontWeight: 600, color: "#991B1B" }}>
                      Process Refund
                    </h4>

                    {/* Refund Amount */}
                    <div style={{ marginBottom: 16 }}>
                      <label style={{
                        display: "block",
                        fontSize: 13,
                        fontWeight: 600,
                        color: "#374151",
                        marginBottom: 6
                      }}>
                        Refund Amount *
                      </label>
                      <div style={{ position: "relative" }}>
                        <span style={{
                          position: "absolute",
                          left: 12,
                          top: "50%",
                          transform: "translateY(-50%)",
                          color: "#6B7280",
                          fontSize: 14,
                          fontWeight: 500
                        }}>{getCurrSym()}</span>
                        <input
                          type="number"
                          {...moneyNumericProps}
                          placeholder={`Max: ${formatMoney(refundBillingInfo.billing.refundable_amount)}`}
                          value={refundAmount}
                          onChange={(e) => setRefundAmount(e.target.value)}
                          max={refundBillingInfo.billing.refundable_amount}
                          min="0"
                          step="0.01"
                          style={{
                            width: "100%",
                            padding: "10px 12px 10px 28px",
                            border: "1px solid #D1D5DB",
                            borderRadius: 6,
                            fontSize: 14,
                            fontWeight: 500,
                            outline: "none",
                            boxSizing: "border-box"
                          }}
                        />
                      </div>
                    </div>

                    {/* Refund Method */}
                    <div style={{ marginBottom: 16 }}>
                      <label style={{
                        display: "block",
                        fontSize: 13,
                        fontWeight: 600,
                        color: "#374151",
                        marginBottom: 6
                      }}>
                        Refund Method
                      </label>
                      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                        {PAYMENT_METHODS.map(method => (
                          <button
                            key={method.id}
                            type="button"
                            onClick={() => setRefundMethod(method.id)}
                            style={{
                              padding: "8px 12px",
                              border: refundMethod === method.id
                                ? "2px solid #EF4444"
                                : "1px solid #D1D5DB",
                              borderRadius: 6,
                              background: refundMethod === method.id
                                ? "#FEF2F2"
                                : "#FFFFFF",
                              cursor: "pointer",
                              fontSize: 12,
                              fontWeight: refundMethod === method.id ? 600 : 400,
                              display: "flex",
                              alignItems: "center",
                              gap: 4,
                              color: refundMethod === method.id
                                ? "#EF4444"
                                : "#374151"
                            }}
                          >
                            <span>{method.icon}</span> {method.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Refund Reason */}
                    <div style={{ marginBottom: 16 }}>
                      <label style={{
                        display: "block",
                        fontSize: 13,
                        fontWeight: 600,
                        color: "#374151",
                        marginBottom: 6
                      }}>
                        Reason for Refund *
                      </label>
                      <textarea
                        value={refundReason}
                        onChange={(e) => setRefundReason(e.target.value)}
                        placeholder="Enter reason for refund (required)"
                        style={{
                          width: "100%",
                          padding: "10px 12px",
                          border: "1px solid #D1D5DB",
                          borderRadius: 6,
                          fontSize: 13,
                          minHeight: 80,
                          resize: "vertical",
                          outline: "none",
                          fontFamily: "inherit",
                          boxSizing: "border-box"
                        }}
                      />
                    </div>

                    {/* Process Button */}
                    <button
                      onClick={handleProcessRefund}
                      disabled={
                        !refundAmount ||
                        parseFloat(refundAmount) <= 0 ||
                        processingRefund ||
                        !refundReason.trim()
                      }
                      style={{
                        width: "100%",
                        padding: "12px 20px",
                        background: refundAmount && parseFloat(refundAmount) > 0 && refundReason.trim()
                          ? "linear-gradient(135deg, #EF4444, #DC2626)"
                          : "#D1D5DB",
                        color: "white",
                        border: "none",
                        borderRadius: 6,
                        fontSize: 14,
                        fontWeight: 600,
                        cursor: refundAmount && parseFloat(refundAmount) > 0 && refundReason.trim()
                          ? "pointer"
                          : "not-allowed",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        gap: 8
                      }}
                    >
                      {processingRefund ? (
                        "Processing..."
                      ) : (
                        <>
                          <FiRotateCcw size={16} />
                          Process Refund of {formatMoney(parseFloat(refundAmount || 0))}
                        </>
                      )}
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div className="crm-modal-footer" style={{ padding: "12px 18px" }}>
              <button
                onClick={() => {
                  setShowRefundModal(false);
                  setRefundAmount('');
                  setRefundReason('');
                  setRefundMethod('cash');
                }}
                style={{
                  padding: "8px 16px",
                  background: "#6B7280",
                  color: "white",
                  border: "none",
                  borderRadius: 6,
                  fontSize: 13,
                  fontWeight: 500,
                  cursor: "pointer"
                }}
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
      <ConfirmationModal
        isOpen={confirmation.isOpen}
        title={confirmation.title}
        message={confirmation.message}
        confirmLabel={confirmation.confirmLabel}
        onConfirm={confirmation.onConfirm}
        onCancel={() => setConfirmation({ ...confirmation, isOpen: false })}
      />

      {showJobCard && jobCardData && (
        <ServiceJobCardModal
          jobCard={jobCardData}
          onClose={() => {
            setShowJobCard(false);
            setJobCardData(null);
          }}
          onSignatureSaved={(sig) => {
            setJobCardData((prev) =>
              prev ? { ...prev, signatureDataUrl: sig } : prev
            );
            if (onJobUpdated && job?.id) {
              onJobUpdated(job.id);
            }
          }}
        />
      )}

    </div>
  );
}
