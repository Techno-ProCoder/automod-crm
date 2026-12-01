import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  FiClipboard,
  FiClock,
  FiFilter,
  FiMapPin,
  FiMonitor,
  FiRefreshCw,
  FiSearch,
  FiTool,
  FiUser,
  FiX,
} from "react-icons/fi";
import { HiStar } from "react-icons/hi2";
import api from "../../services/api";
import { getApiPrefix } from "../../utils/apiPrefix";
import { useAuth } from "../../contexts/AuthContext";
import CrmSkeleton from "../../components/shared/CrmSkeleton";
import JobDetailsModal from "../../components/forms/JobDetailsModal";
import { getJobStartTimeFromDetails, parseJobDetails } from "../../utils/jobCreationTimer";
import { playNotificationSoundForType } from "../../utils/notificationSounds";
import { showInfo, showSuccess } from "../../components/shared/NotificationContainer";
import { useSilentPoll } from "../../hooks/useSilentPoll";
import { REFRESH_INTERVALS } from "../../constants/refreshIntervals";
import { isPreJobStepName, isStageStepCompleted } from "../../utils/jobStageSteps";
import {
  formatVehiclePlateLine,
  parseJobVehicleDetails,
} from "../../utils/vehicleDisplay";

const STEP_PHASE_THEME = {
  pre_job: {
    accent: "#3B82F6",
    badgeBg: "#DBEAFE",
    badgeColor: "#1D4ED8",
    label: "Pre-Job",
  },
  service: {
    accent: "#FF7A00",
    badgeBg: "#FFEDD5",
    badgeColor: "#C2410C",
    label: "In Progress",
  },
  post_job: {
    accent: "#10B981",
    badgeBg: "#D1FAE5",
    badgeColor: "#047857",
    label: "Post-Job",
  },
  reimage: {
    accent: "#EC4899",
    badgeBg: "#FCE7F3",
    badgeColor: "#9F1239",
    label: "Re-Image",
  },
};

const PRE_JOB_PATTERNS = ["RECEIVED", "INSPECTION", "CHECK-IN", "CHECKIN"];
const RECHECK_PATTERNS = ["READY FOR PICKUP", "PICKUP", "PAYMENT", "DELIVERY"];
const REIMAGE_PATTERNS = ["RE-IMAGE", "REIMAGE"];

const NEW_JOB_MINUTES = 30;

const STATUS_THEME = {
  new: {
    accent: "#3B82F6",
    badgeBg: "#DBEAFE",
    badgeColor: "#1D4ED8",
    label: "New",
    statBg: "#EFF6FF",
    statColor: "#2563EB",
  },
  pending: {
    accent: "#F59E0B",
    badgeBg: "#FEF3C7",
    badgeColor: "#B45309",
    label: "Pending",
    statBg: "#FFFBEB",
    statColor: "#D97706",
  },
  not_started: {
    accent: "#9CA3AF",
    badgeBg: "#F3F4F6",
    badgeColor: "#4B5563",
    label: "Not Started",
    statBg: "#F9FAFB",
    statColor: "#6B7280",
  },
  waiting: {
    accent: "#4F46E5",
    badgeBg: "#E0E7FF",
    badgeColor: "#3730A3",
    label: "Waiting",
    statBg: "#EEF2FF",
    statColor: "#4338CA",
  },
  in_progress: {
    accent: "#FF7A00",
    badgeBg: "#FFEDD5",
    badgeColor: "#C2410C",
    label: "In Progress",
    statBg: "#FFF7ED",
    statColor: "#EA580C",
  },
  delayed: {
    accent: "#EF4444",
    badgeBg: "#FEE2E2",
    badgeColor: "#B91C1C",
    label: "Delayed",
    statBg: "#FEF2F2",
    statColor: "#DC2626",
  },
};

const COLORS = {
  bg: "#F3F4F6",
  card: "#FFFFFF",
  border: "#E5E7EB",
  title: "#111827",
  body: "#374151",
  muted: "#6B7280",
  primary: "#FF7A00",
  error: "#EF4444",
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function normalizeStatus(status) {
  return String(status || "")
    .toLowerCase()
    .replace(/\s+/g, "_");
}

function getJobDisplayLabel(job) {
  if (!job) return "—";
  return job.job_code || job.human_code || `Job #${job.id}`;
}

function isJobDelayed(job) {
  return job?.delayed === true || normalizeStatus(job?.status) === "delayed";
}

function isNewJob(job) {
  if (!job?.created_at) return false;
  const ageMs = Date.now() - new Date(job.created_at).getTime();
  return ageMs < NEW_JOB_MINUTES * 60 * 1000;
}

function getDisplayStatus(job) {
  if (isJobDelayed(job)) return "delayed";
  const norm = normalizeStatus(job?.status);
  if (norm === "in_progress") return "in_progress";
  if (norm === "waiting") return "waiting";
  if (norm === "not_started" || norm === "pending" || !norm) {
    return isNewJob(job) ? "new" : "not_started";
  }
  return norm || "not_started";
}

/** Jobs that belong in the Command Station Waiting Queue (not yet actively worked). */
function isWaitingQueueJob(job) {
  const displayStatus = getDisplayStatus(job);
  return (
    displayStatus === "waiting" ||
    displayStatus === "not_started" ||
    displayStatus === "new"
  );
}

function parseServices(job) {
  if (Array.isArray(job?.service_names) && job.service_names.length > 0) {
    return job.service_names;
  }

  let svc = job?.services;
  if (typeof svc === "string") {
    try {
      svc = JSON.parse(svc);
    } catch {
      svc = [];
    }
  }
  if (!Array.isArray(svc)) svc = [];

  const names = [];
  const seen = new Set();

  const pushName = (name) => {
    const trimmed = String(name || "").trim();
    if (!trimmed || UUID_RE.test(trimmed) || seen.has(trimmed.toLowerCase())) return;
    seen.add(trimmed.toLowerCase());
    names.push(trimmed);
  };

  for (const entry of svc) {
    if (entry && typeof entry === "object") {
      pushName(entry.name || entry.service_name);
    } else if (typeof entry === "string" && !UUID_RE.test(entry)) {
      pushName(entry);
    }
  }

  if (names.length === 0 && Array.isArray(job?.stages)) {
    for (const stage of job.stages) {
      const stageName = stage?.service_name || stage?.serviceName;
      if (stageName) {
        const base = String(stageName).split(" — ")[0].split(" - ")[0].trim();
        pushName(base);
      }
    }
  }

  return names;
}

function getJobDescription(job) {
  if (job?.additional_notes?.trim()) return job.additional_notes.trim();
  const details = job?.details;
  if (typeof details === "string" && details.trim() && !details.trim().startsWith("{")) {
    return details.trim();
  }
  return "";
}

function parseVehicleDetails(job) {
  return parseJobVehicleDetails(job);
}

function getVehiclePlateLine(job) {
  return formatVehiclePlateLine(parseJobVehicleDetails(job));
}

function getJobStartTime(job) {
  return getJobStartTimeFromDetails(job);
}

function getBufferMinutes(job) {
  const details = parseJobDetails(job?.details);
  return Number(details.buffer_time_minutes) || 0;
}

function formatHMS(seconds) {
  const safe = Math.max(0, Number(seconds) || 0);
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function getWaitSeconds(job) {
  const created = job?.created_at;
  if (!created) return 0;
  return Math.floor((Date.now() - new Date(created).getTime()) / 1000);
}

function getActiveElapsedSeconds(job) {
  const displayStatus = getDisplayStatus(job);
  if (displayStatus === "in_progress") {
    const start = getJobStartTime(job);
    if (!start) return 0;
    const bufferSec = getBufferMinutes(job) * 60;
    const wall = Math.floor((Date.now() - new Date(start).getTime()) / 1000);
    return Math.max(0, wall - bufferSec);
  }
  if (displayStatus === "delayed") {
    if (Array.isArray(job?.delays) && job.delays.length > 0) {
      const sorted = [...job.delays].sort((a, b) => new Date(b.at || 0) - new Date(a.at || 0));
      const at = sorted[0]?.at;
      if (at) return Math.floor((Date.now() - new Date(at).getTime()) / 1000);
    }
  }
  return getWaitSeconds(job);
}

function getDelayedSinceIso(job) {
  if (Array.isArray(job?.delays) && job.delays.length > 0) {
    const sorted = [...job.delays].sort((a, b) => new Date(b.at || 0) - new Date(a.at || 0));
    return sorted[0]?.at || job.created_at;
  }
  return job.created_at;
}

function normalizeJobPriority(priority) {
  return String(priority || "normal").toLowerCase() === "high" ? "high" : "normal";
}

function getActiveStage(job) {
  const stages = job?.stages;
  if (!Array.isArray(stages) || stages.length === 0) return null;

  for (const stage of stages) {
    const st = normalizeStatus(stage?.status);
    if (st === "in_progress" || (stage?.started_at && !stage?.completed_at)) {
      return stage;
    }
  }

  for (const stage of stages) {
    const st = normalizeStatus(stage?.status);
    if (st !== "completed" && st !== "done") return stage;
  }

  return stages[0];
}

function getStageStepName(stage) {
  if (!stage) return null;
  const name = stage.name || stage.step_name;
  if (!name) return null;
  const parts = String(name).split(/\s*[—–-]\s*/);
  return parts.length > 1 ? parts[parts.length - 1].trim() : String(name).trim();
}

function getAssigneeLabel(job) {
  const stage = getActiveStage(job);
  if (stage?.staff_name) return String(stage.staff_name).trim();
  if (!stage?.staffId) {
    const bay = job?.bays?.name || job?.bays?.bay_number;
    return bay ? `Bay ${bay}` : "Unassigned";
  }
  if (typeof stage.staffId === "string" && stage.staffId.startsWith("group_")) {
    return "Team assigned";
  }
  return "Assigned";
}

function getNextActionLabel(job) {
  const stage = getActiveStage(job);
  const stepName = getStageStepName(stage);
  if (stepName) return stepName;

  const latest = getLatestUpdate(job);
  if (latest?.message && latest.message !== "Job created") return latest.message;

  const services = parseServices(job);
  if (services.length > 0) return services[0];

  return "Awaiting next step";
}

function getDelayReason(job) {
  if (!Array.isArray(job?.delays) || job.delays.length === 0) return null;
  const sorted = [...job.delays].sort((a, b) => new Date(b.at || 0) - new Date(a.at || 0));
  return sorted[0]?.reason?.trim() || null;
}

function getPrimaryService(job) {
  const services = parseServices(job);
  return services[0] || "—";
}

function jobMatchesSearch(job, query) {
  if (!query) return true;
  const vehicle = parseVehicleDetails(job);
  const haystack = [
    getJobDisplayLabel(job),
    vehicle.title,
    vehicle.plate,
    vehicle.color,
    getVehiclePlateLine(job),
    ...parseServices(job),
    getJobDescription(job),
  ]
    .join(" ")
    .toLowerCase();
  return haystack.includes(query);
}

function identifyStagePhase(stage) {
  if (!stage) return "service";
  const explicit = stage.stageType || stage.stage_type;
  if (explicit) {
    const norm = String(explicit).toLowerCase();
    if (norm === "pre_job" || norm === "pre-job") return "pre_job";
    if (norm === "reimage" || norm === "re-image") return "reimage";
    if (norm === "recheck" || norm === "post_job" || norm === "post-job") return "post_job";
    return "service";
  }

  // "Service — Step" is always service work (even if step is named Received/Inspection)
  if (/\s*[—–-]\s*/.test(String(stage.name || stage.step_name || ""))) {
    return "service";
  }

  const upper = String(stage.name || stage.step_name || "").toUpperCase();
  if (PRE_JOB_PATTERNS.some((p) => upper.includes(p)) || isPreJobStepName(stage.name)) {
    return "pre_job";
  }
  if (REIMAGE_PATTERNS.some((p) => upper.includes(p))) return "reimage";
  if (RECHECK_PATTERNS.some((p) => upper.includes(p))) return "post_job";
  return "service";
}

function isReimageStageNotNeeded(stage) {
  const upper = String(stage?.name || "").toUpperCase();
  return (
    REIMAGE_PATTERNS.some((p) => upper.includes(p)) &&
    String(stage?.status || "") === "Not Needed"
  );
}

function getJobCompletion(job) {
  const stages = job?.stages;
  if (!Array.isArray(stages) || stages.length === 0) {
    return { percent: 0, completed: 0, total: 0 };
  }

  let total = 0;
  let completed = 0;
  for (const stage of stages) {
    if (isReimageStageNotNeeded(stage)) continue;
    total += 1;
    if (isStageStepCompleted(stage)) completed += 1;
  }

  const percent = total > 0 ? Math.round((completed / total) * 100) : 0;
  return { percent, completed, total };
}

function getActiveJobCardTheme(job) {
  const displayStatus = getDisplayStatus(job);
  if (displayStatus === "delayed") {
    return { ...STATUS_THEME.delayed, phase: "delayed" };
  }
  const stage = getActiveStage(job);
  const phase = identifyStagePhase(stage);
  return { ...STEP_PHASE_THEME[phase], phase };
}

function formatShortTime(iso) {
  if (!iso) return "—";
  return new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

function formatRelativeTime(iso) {
  if (!iso) return "";
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "Just now";
  if (mins === 1) return "1 min ago";
  if (mins < 60) return `${mins} mins ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs === 1) return "1 hour ago";
  if (hrs < 24) return `${hrs} hours ago`;
  return new Date(iso).toLocaleDateString();
}

function getLatestUpdate(job) {
  let best = { message: "Job created", at: job.created_at };

  if (Array.isArray(job?.delays) && job.delays.length > 0) {
    const sorted = [...job.delays].sort((a, b) => new Date(b.at || 0) - new Date(a.at || 0));
    const latest = sorted[0];
    if (latest?.at && new Date(latest.at) >= new Date(best.at || 0)) {
      best = {
        message: latest.reason?.trim() || "Step delayed",
        at: latest.at,
      };
    }
  }

  if (Array.isArray(job?.stages)) {
    for (const stage of job.stages) {
      const at = stage?.completed_at || stage?.ended_at || stage?.finished_at;
      if (!at) continue;
      if (new Date(at) >= new Date(best.at || 0)) {
        const stepName = stage?.name || stage?.step_name;
        best = {
          message: stepName ? `${stepName} completed` : "Step completed",
          at,
        };
      } else if (stage?.started_at && new Date(stage.started_at) >= new Date(best.at || 0)) {
        const stepName = stage?.name || stage?.step_name;
        const msg = stepName?.toLowerCase().includes("material") ? "Material applied" : `${stepName || "Step"} started`;
        best = { message: msg, at: stage.started_at };
      }
    }
  }

  if (normalizeStatus(job?.status) === "in_progress" && getJobStartTime(job)) {
    const started = getJobStartTime(job);
    if (new Date(started) > new Date(best.at || 0) && best.message === "Job created") {
      best = { message: "Job started", at: started };
    }
  }

  return best;
}

function isActiveBoardJob(job) {
  const norm = normalizeStatus(job?.status);
  return (
    norm === "pending" ||
    norm === "not_started" ||
    norm === "waiting" ||
    norm === "in_progress" ||
    norm === "delayed" ||
    job?.delayed === true
  );
}

function filterActiveJobs(jobs) {
  return (jobs || [])
    .filter(isActiveBoardJob)
    .sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
}

function CommandStationTimer({ job, displayStatus, theme }) {
  const [elapsed, setElapsed] = useState(0);
  const isInProgress = displayStatus === "in_progress";

  useEffect(() => {
    const tick = () => {
      if (isInProgress) {
        const start = getJobStartTime(job);
        if (!start) {
          setElapsed(0);
          return;
        }
        const bufferSec = getBufferMinutes(job) * 60;
        const wall = Math.floor((Date.now() - new Date(start).getTime()) / 1000);
        setElapsed(Math.max(0, wall - bufferSec));
      } else {
        const created = job?.created_at;
        if (!created) {
          setElapsed(0);
          return;
        }
        setElapsed(Math.floor((Date.now() - new Date(created).getTime()) / 1000));
      }
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [job, isInProgress]);

  return (
    <div
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 5,
        fontSize: 13,
        fontWeight: 700,
        color: theme.accent,
        fontVariantNumeric: "tabular-nums",
      }}
    >
      <FiClock size={14} />
      <span>{formatHMS(elapsed)}</span>
    </div>
  );
}

function CommandStationBanner({ type, message, onDismiss }) {
  const isNew = type === "new";
  useEffect(() => {
    const t = setTimeout(onDismiss, 8000);
    return () => clearTimeout(t);
  }, [onDismiss]);

  return (
    <div
      style={{
        position: "fixed",
        top: 80,
        left: "50%",
        transform: "translateX(-50%)",
        zIndex: 1000,
        minWidth: 320,
        maxWidth: "90vw",
        padding: "14px 24px",
        borderRadius: 10,
        background: isNew
          ? "linear-gradient(135deg, #3B82F6 0%, #2563EB 100%)"
          : "linear-gradient(135deg, #10B981 0%, #059669 100%)",
        color: "#fff",
        fontSize: 18,
        fontWeight: 700,
        boxShadow: "0 8px 32px rgba(0,0,0,0.15)",
        textAlign: "center",
        cursor: "pointer",
      }}
      onClick={onDismiss}
      role="alert"
    >
      {isNew ? "New Job Added" : "Job Completed"} — {message}
    </div>
  );
}

function WaitingQueueFilters({ search, onSearchChange, priority, onPriorityChange, sort, onSortChange }) {
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: 8,
        marginBottom: 12,
        flexShrink: 0,
      }}
    >
      <div style={{ position: "relative" }}>
        <FiSearch
          size={13}
          style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)", color: COLORS.muted }}
        />
        <input
          type="text"
          value={search}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder="Search queue..."
          style={{
            width: "100%",
            padding: "7px 10px 7px 30px",
            borderRadius: 8,
            border: `1px solid ${COLORS.border}`,
            fontSize: 12,
            boxSizing: "border-box",
            outline: "none",
          }}
        />
      </div>
      <div style={{ display: "flex", gap: 8 }}>
        <select
          value={priority}
          onChange={(e) => onPriorityChange(e.target.value)}
          style={{
            flex: 1,
            padding: "7px 8px",
            borderRadius: 8,
            border: `1px solid ${COLORS.border}`,
            background: COLORS.card,
            fontSize: 11,
            fontWeight: 600,
            color: COLORS.body,
            cursor: "pointer",
          }}
        >
          <option value="all">All Priority</option>
          <option value="high">High Priority</option>
          <option value="normal">Normal</option>
        </select>
        <select
          value={sort}
          onChange={(e) => onSortChange(e.target.value)}
          style={{
            flex: 1,
            padding: "7px 8px",
            borderRadius: 8,
            border: `1px solid ${COLORS.border}`,
            background: COLORS.card,
            fontSize: 11,
            fontWeight: 600,
            color: COLORS.body,
            cursor: "pointer",
          }}
        >
          <option value="longest">Longest Wait</option>
          <option value="newest">Newest First</option>
          <option value="oldest">Oldest Created</option>
        </select>
      </div>
    </div>
  );
}

function JobCompletionPie({ percent, color, size = 44 }) {
  const safe = Math.max(0, Math.min(100, Number(percent) || 0));
  const inner = Math.round(size * 0.72);

  return (
    <div
      title={`${safe}% complete`}
      style={{
        width: size,
        height: size,
        borderRadius: "50%",
        background: `conic-gradient(${color} ${safe}%, ${COLORS.border} 0)`,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        flexShrink: 0,
      }}
    >
      <div
        style={{
          width: inner,
          height: inner,
          borderRadius: "50%",
          background: COLORS.card,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontSize: size <= 40 ? 9 : 10,
          fontWeight: 800,
          color,
          fontVariantNumeric: "tabular-nums",
        }}
      >
        {safe}%
      </div>
    </div>
  );
}

function ActiveJobCard({ job, onClick }) {
  const displayStatus = getDisplayStatus(job);
  const theme = getActiveJobCardTheme(job);
  const completion = getJobCompletion(job);
  const vehicle = parseVehicleDetails(job);
  const plateLine = getVehiclePlateLine(job);
  const service = getPrimaryService(job);
  const assignee = getAssigneeLabel(job);
  const nextAction = getNextActionLabel(job);
  const delayReason = getDelayReason(job);
  const isDelayed = displayStatus === "delayed";

  const handleActivate = () => {
    if (onClick) onClick(job);
  };

  return (
    <article
      role="button"
      tabIndex={0}
      onClick={handleActivate}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          handleActivate();
        }
      }}
      style={{
        background: COLORS.card,
        border: `1px solid ${theme.accent}33`,
        borderRadius: 12,
        overflow: "hidden",
        display: "flex",
        flexDirection: "column",
        boxShadow: "0 1px 4px rgba(15, 23, 42, 0.06)",
        transition: "box-shadow 0.2s ease, transform 0.2s ease",
        cursor: onClick ? "pointer" : "default",
      }}
      onMouseEnter={(e) => {
        e.currentTarget.style.boxShadow = `0 6px 20px ${theme.accent}18`;
        e.currentTarget.style.transform = "translateY(-1px)";
      }}
      onMouseLeave={(e) => {
        e.currentTarget.style.boxShadow = "0 1px 4px rgba(15, 23, 42, 0.06)";
        e.currentTarget.style.transform = "translateY(0)";
      }}
    >
      <div style={{ height: 4, background: theme.accent, flexShrink: 0 }} />

      <div style={{ padding: "14px 16px 12px", display: "flex", flexDirection: "column", gap: 12, flex: 1 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10 }}>
          <div style={{ minWidth: 0, flex: 1 }}>
            <div style={{ fontSize: 13, fontWeight: 700, color: theme.accent, letterSpacing: "-0.01em" }}>
              {getJobDisplayLabel(job)}
            </div>
            <div style={{ fontSize: 18, fontWeight: 800, color: COLORS.title, marginTop: 4, lineHeight: 1.2 }}>
              {vehicle.title}
            </div>
            {plateLine ? (
              <div
                style={{
                  fontSize: 12,
                  fontWeight: 600,
                  color: COLORS.body,
                  marginTop: 4,
                  wordBreak: "break-word",
                  lineHeight: 1.35,
                }}
              >
                {plateLine}
              </div>
            ) : null}
          </div>
          <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 8, flexShrink: 0 }}>
            <JobCompletionPie percent={completion.percent} color={theme.accent} />
            <span
              style={{
                padding: "4px 10px",
                borderRadius: 999,
                fontSize: 10,
                fontWeight: 800,
                letterSpacing: "0.05em",
                textTransform: "uppercase",
                background: theme.badgeBg,
                color: theme.badgeColor,
                whiteSpace: "nowrap",
              }}
            >
              {theme.label}
            </span>
          </div>
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "1fr 1fr",
            gap: "10px 16px",
            fontSize: 12,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0 }}>
            <FiTool size={13} color={COLORS.muted} style={{ flexShrink: 0 }} />
            <span style={{ color: COLORS.body, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {service}
            </span>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 6, justifyContent: "flex-end" }}>
            <FiClock size={13} color={theme.accent} />
            <CommandStationTimer job={job} displayStatus={displayStatus} theme={theme} />
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0 }}>
            <FiUser size={13} color={COLORS.muted} style={{ flexShrink: 0 }} />
            <span style={{ color: COLORS.body, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {assignee}
            </span>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 6, justifyContent: "flex-end" }}>
            <span style={{ fontSize: 11, color: COLORS.muted }}>
              {isDelayed ? "Delayed since" : "Started"}{" "}
              {formatShortTime(isDelayed ? getDelayedSinceIso(job) : getJobStartTime(job))}
            </span>
          </div>
        </div>

        {isDelayed && delayReason ? (
          <div
            style={{
              display: "flex",
              alignItems: "flex-start",
              gap: 6,
              padding: "8px 10px",
              borderRadius: 8,
              background: "#FEF2F2",
              border: "1px solid #FECACA",
            }}
          >
            <FiX size={14} color={STATUS_THEME.delayed.accent} style={{ flexShrink: 0, marginTop: 1 }} />
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 10, fontWeight: 700, color: STATUS_THEME.delayed.accent, textTransform: "uppercase", letterSpacing: "0.05em" }}>
                Reason
              </div>
              <div style={{ fontSize: 12, color: COLORS.body, marginTop: 2 }}>{delayReason}</div>
            </div>
          </div>
        ) : null}
      </div>

      <div
        style={{
          padding: "10px 16px",
          borderTop: `1px solid ${COLORS.border}`,
          background: "#FAFAFA",
        }}
      >
        <div style={{ fontSize: 10, fontWeight: 700, color: COLORS.muted, textTransform: "uppercase", marginBottom: 4, letterSpacing: "0.06em" }}>
          {isDelayed ? "Latest Update" : "Current Step"}
          {!isDelayed && completion.total > 0 ? (
            <span style={{ fontWeight: 600, textTransform: "none", letterSpacing: 0, marginLeft: 6 }}>
              · {completion.completed}/{completion.total} steps
            </span>
          ) : null}
        </div>
        <div style={{ fontSize: 13, fontWeight: 600, color: COLORS.body }}>{nextAction}</div>
      </div>
    </article>
  );
}

function WaitingQueueTimer({ job, theme, highlight }) {
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => {
    const tick = () => setElapsed(getWaitSeconds(job));
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [job]);

  return (
    <div
      style={{
        fontSize: 14,
        fontWeight: 800,
        color: highlight ? theme.accent : COLORS.title,
        fontVariantNumeric: "tabular-nums",
        display: "flex",
        alignItems: "center",
        gap: 4,
      }}
    >
      <FiClock size={13} color={highlight ? theme.accent : COLORS.muted} />
      {formatHMS(elapsed)}
    </div>
  );
}

function WaitingQueueItem({ job, position, onClick, highlight }) {
  const displayStatus = getDisplayStatus(job);
  const theme = STATUS_THEME[displayStatus] || STATUS_THEME.waiting;
  const vehicle = parseVehicleDetails(job);
  const plateLine = getVehiclePlateLine(job);
  const service = getPrimaryService(job);
  const priority = normalizeJobPriority(job?.priority);
  const isHigh = priority === "high";

  const handleActivate = () => {
    if (onClick) onClick(job);
  };

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={handleActivate}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          handleActivate();
        }
      }}
      style={{
        display: "flex",
        alignItems: "center",
        gap: 12,
        padding: "12px 14px",
        borderRadius: 10,
        background: highlight ? "#FEF2F2" : COLORS.card,
        border: `1px solid ${highlight ? "#FECACA" : COLORS.border}`,
        cursor: onClick ? "pointer" : "default",
        transition: "background 0.15s ease, border-color 0.15s ease",
      }}
      onMouseEnter={(e) => {
        if (!highlight) {
          e.currentTarget.style.background = "#F9FAFB";
          e.currentTarget.style.borderColor = `${theme.accent}44`;
        }
      }}
      onMouseLeave={(e) => {
        if (!highlight) {
          e.currentTarget.style.background = COLORS.card;
          e.currentTarget.style.borderColor = COLORS.border;
        }
      }}
    >
      <div
        style={{
          width: 32,
          height: 32,
          borderRadius: 8,
          background: highlight ? STATUS_THEME.delayed.accent : theme.accent,
          color: "#fff",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontSize: 14,
          fontWeight: 800,
          flexShrink: 0,
        }}
      >
        {position}
      </div>

      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 12, fontWeight: 700, color: theme.accent }}>{getJobDisplayLabel(job)}</div>
        <div style={{ fontSize: 14, fontWeight: 800, color: COLORS.title, marginTop: 2 }}>{vehicle.title}</div>
        {plateLine ? (
          <div
            style={{
              fontSize: 11,
              fontWeight: 600,
              color: COLORS.body,
              marginTop: 2,
              wordBreak: "break-word",
              lineHeight: 1.35,
            }}
          >
            {plateLine}
          </div>
        ) : null}
        <div style={{ fontSize: 11, color: COLORS.muted, marginTop: 2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          {service}
        </div>
        <div style={{ fontSize: 10, color: COLORS.muted, marginTop: 4 }}>
          Created {formatShortTime(job.created_at)} · {formatRelativeTime(job.created_at)}
        </div>
      </div>

      <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 6, flexShrink: 0 }}>
        <span
          style={{
            fontSize: 9,
            fontWeight: 800,
            letterSpacing: "0.06em",
            textTransform: "uppercase",
            color: highlight ? STATUS_THEME.delayed.accent : theme.badgeColor,
          }}
        >
          {theme.label}
        </span>
        <WaitingQueueTimer job={job} theme={highlight ? STATUS_THEME.delayed : theme} highlight={highlight} />
        <div
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 4,
            fontSize: 10,
            fontWeight: 700,
            color: isHigh ? "#EF4444" : "#6366F1",
          }}
        >
          {isHigh ? <HiStar size={12} /> : null}
          {isHigh ? "High Priority" : "Normal"}
        </div>
      </div>
    </div>
  );
}

export default function CommandStation() {
  const { user } = useAuth();
  const [jobs, setJobs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [lastUpdated, setLastUpdated] = useState(null);
  const [banner, setBanner] = useState(null);
  const [waitingSearch, setWaitingSearch] = useState("");
  const [waitingPriority, setWaitingPriority] = useState("all");
  const [waitingSort, setWaitingSort] = useState("longest");
  const [selectedJob, setSelectedJob] = useState(null);

  const prevSnapshotRef = useRef(null);
  const isFirstPollRef = useRef(true);

  const fetchJobs = useCallback(async (silent = false) => {
    if (document.hidden) return;
    try {
      if (!silent) setLoading(true);
      const res = await api.get(`/${getApiPrefix()}/jobs?active=1`);
      const rawJobs = res.data?.jobs || [];
      const activeJobs = filterActiveJobs(rawJobs);

      if (!isFirstPollRef.current && prevSnapshotRef.current) {
        const prev = prevSnapshotRef.current;
        const prevIds = new Set(prev.map((j) => j.id));
        const nextIds = new Set(activeJobs.map((j) => j.id));

        for (const job of activeJobs) {
          if (!prevIds.has(job.id)) {
            const label = getJobDisplayLabel(job);
            setBanner({ type: "new", message: label });
            void playNotificationSoundForType("job_created");
            showInfo("New Job Added", `${label} — ${parseVehicleDetails(job).title}`);
            break;
          }
        }

        for (const prevJob of prev) {
          if (prevIds.has(prevJob.id) && !nextIds.has(prevJob.id)) {
            const label = getJobDisplayLabel(prevJob);
            setBanner({ type: "completed", message: label });
            void playNotificationSoundForType("job_completed");
            showSuccess("Job Completed", label);
            break;
          }
        }
      }

      prevSnapshotRef.current = activeJobs.map((j) => ({
        id: j.id,
        status: j.status,
        job_code: j.job_code,
        human_code: j.human_code,
      }));
      isFirstPollRef.current = false;

      setJobs(activeJobs);
      setError(null);
      setLastUpdated(new Date());
    } catch (err) {
      console.error("Command Station fetch error:", err);
      if (!silent) {
        setError(err.response?.data?.message || "Failed to load jobs");
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchJobs(false);
  }, [fetchJobs]);

  useSilentPoll(() => fetchJobs(true), REFRESH_INTERVALS.CRITICAL);

  const openJobDetails = useCallback(async (job) => {
    if (!job?.id) return;
    try {
      const res = await api.get(`/${getApiPrefix()}/jobs/${job.id}`);
      const fullJob = res.data?.job || res.data?.data || res.data;
      setSelectedJob(fullJob);
    } catch (err) {
      console.error("Command Station — open job details:", err);
      setSelectedJob(job);
    }
  }, []);

  const branchName =
    user?.locationName ||
    user?.location_name ||
    jobs[0]?.locations?.name ||
    "Branch";

  const activeJobs = useMemo(() => {
    const active = jobs.filter((job) => {
      const displayStatus = getDisplayStatus(job);
      return displayStatus === "in_progress" || displayStatus === "delayed";
    });

    active.sort((a, b) => {
      const aDelayed = getDisplayStatus(a) === "delayed" ? 1 : 0;
      const bDelayed = getDisplayStatus(b) === "delayed" ? 1 : 0;
      if (bDelayed !== aDelayed) return bDelayed - aDelayed;
      return getActiveElapsedSeconds(b) - getActiveElapsedSeconds(a);
    });

    return active;
  }, [jobs]);

  const waitingJobs = useMemo(() => {
    const q = waitingSearch.trim().toLowerCase();
    let waiting = jobs.filter(isWaitingQueueJob);

    if (q) {
      waiting = waiting.filter((job) => jobMatchesSearch(job, q));
    }

    if (waitingPriority !== "all") {
      waiting = waiting.filter((job) => normalizeJobPriority(job?.priority) === waitingPriority);
    }

    waiting.sort((a, b) => {
      if (waitingSort === "newest") {
        return new Date(b.created_at) - new Date(a.created_at);
      }
      if (waitingSort === "oldest") {
        return new Date(a.created_at) - new Date(b.created_at);
      }
      return getWaitSeconds(b) - getWaitSeconds(a);
    });

    return waiting;
  }, [jobs, waitingSearch, waitingPriority, waitingSort]);

  if (loading && jobs.length === 0) {
    return (
      <CrmSkeleton name="tier7-command-station" loading layout="tier5-jobs">
        <div style={{ minHeight: "60vh" }} />
      </CrmSkeleton>
    );
  }

  return (
    <div style={{ padding: 16, fontFamily: "'Inter', system-ui, sans-serif", background: COLORS.bg, minHeight: "100%" }}>
      {banner ? (
        <CommandStationBanner
          type={banner.type}
          message={banner.message}
          onDismiss={() => setBanner(null)}
        />
      ) : null}

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 12, marginBottom: 16 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <div
            style={{
              width: 36,
              height: 36,
              borderRadius: 8,
              background: "linear-gradient(135deg, #FFEDD5, #FFF7ED)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <FiMonitor size={18} color={COLORS.primary} />
          </div>
          <div>
            <h1 className="crm-page-header__title">Command Station</h1>
            <p className="crm-page-header__subtitle" style={{ display: "flex", alignItems: "center", gap: 4 }}>
              <FiMapPin size={12} />
              {branchName}
            </p>
          </div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          {lastUpdated ? (
            <div style={{ fontSize: 12, color: COLORS.muted, display: "flex", alignItems: "center", gap: 4 }}>
              <FiClock size={13} />
              Last updated: {lastUpdated.toLocaleTimeString()}
            </div>
          ) : null}
          <button
            type="button"
            onClick={() => fetchJobs(false)}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 4,
              padding: "6px 12px",
              borderRadius: 8,
              border: `1px solid ${COLORS.border}`,
              background: COLORS.card,
              color: COLORS.body,
              cursor: "pointer",
              fontSize: 12,
              fontWeight: 600,
            }}
          >
            <FiRefreshCw size={14} />
            Refresh
          </button>
        </div>
      </div>

      {error ? (
        <div
          style={{
            textAlign: "center",
            padding: 48,
            color: COLORS.error,
            border: `1px solid ${COLORS.error}33`,
            borderRadius: 10,
            background: "#FEF2F2",
          }}
        >
          {error}
        </div>
      ) : (
        <div
          style={{
            display: "flex",
            gap: 16,
            alignItems: "flex-start",
            flexWrap: "wrap",
          }}
        >
          <section style={{ flex: "1 1 480px", minWidth: 0 }}>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                marginBottom: 12,
              }}
            >
              <FiClipboard size={16} color={COLORS.primary} />
              <h2 style={{ margin: 0, fontSize: 14, fontWeight: 800, color: COLORS.title, letterSpacing: "0.04em", textTransform: "uppercase" }}>
                Active Jobs
              </h2>
              <span style={{ fontSize: 12, fontWeight: 600, color: COLORS.muted }}>
                ({activeJobs.length})
              </span>
              <div style={{ marginLeft: "auto", display: "flex", gap: 8, flexWrap: "wrap" }}>
                {Object.entries(STEP_PHASE_THEME).map(([key, phase]) => (
                  <span
                    key={key}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 4,
                      fontSize: 10,
                      fontWeight: 600,
                      color: COLORS.muted,
                    }}
                  >
                    <span
                      style={{
                        width: 8,
                        height: 8,
                        borderRadius: 999,
                        background: phase.accent,
                      }}
                    />
                    {phase.label}
                  </span>
                ))}
              </div>
            </div>

            {activeJobs.length === 0 ? (
              <div
                style={{
                  textAlign: "center",
                  padding: 40,
                  color: COLORS.muted,
                  border: `1px dashed ${COLORS.border}`,
                  borderRadius: 10,
                  background: COLORS.card,
                }}
              >
                {jobs.length === 0
                  ? "No in-progress or delayed jobs at this branch."
                  : "No active jobs right now."}
              </div>
            ) : (
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))",
                  gap: 14,
                }}
              >
                {activeJobs.map((job) => (
                  <ActiveJobCard key={job.id} job={job} onClick={openJobDetails} />
                ))}
              </div>
            )}
          </section>

          <aside
            style={{
              flex: "0 0 340px",
              width: 340,
              maxWidth: "100%",
              background: COLORS.card,
              border: `1px solid ${COLORS.border}`,
              borderRadius: 12,
              padding: 14,
              boxShadow: "0 1px 4px rgba(15, 23, 42, 0.04)",
              maxHeight: "calc(100vh - 220px)",
              display: "flex",
              flexDirection: "column",
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                marginBottom: 12,
                flexShrink: 0,
              }}
            >
              <FiClock size={16} color={STATUS_THEME.waiting.accent} />
              <h2 style={{ margin: 0, fontSize: 14, fontWeight: 800, color: COLORS.title, letterSpacing: "0.04em", textTransform: "uppercase" }}>
                Waiting Queue
              </h2>
              <span style={{ fontSize: 12, fontWeight: 600, color: COLORS.muted }}>
                ({waitingJobs.length})
              </span>
              <FiFilter size={13} color={COLORS.muted} style={{ marginLeft: "auto" }} />
            </div>

            <WaitingQueueFilters
              search={waitingSearch}
              onSearchChange={setWaitingSearch}
              priority={waitingPriority}
              onPriorityChange={setWaitingPriority}
              sort={waitingSort}
              onSortChange={setWaitingSort}
            />

            {waitingJobs.length === 0 ? (
              <div
                style={{
                  textAlign: "center",
                  padding: 32,
                  color: COLORS.muted,
                  border: `1px dashed ${COLORS.border}`,
                  borderRadius: 10,
                  flex: 1,
                }}
              >
                {jobs.filter(isWaitingQueueJob).length === 0
                  ? "No jobs in the waiting queue."
                  : "No waiting jobs match your filters."}
              </div>
            ) : (
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: 10,
                  overflowY: "auto",
                  flex: 1,
                  paddingRight: 2,
                }}
              >
                {waitingJobs.map((job, index) => (
                  <WaitingQueueItem
                    key={job.id}
                    job={job}
                    position={index + 1}
                    highlight={waitingSort === "longest" && index === 0}
                    onClick={openJobDetails}
                  />
                ))}
              </div>
            )}
          </aside>
        </div>
      )}

      {selectedJob ? (
        <JobDetailsModal
          job={selectedJob}
          onClose={() => setSelectedJob(null)}
        />
      ) : null}
    </div>
  );
}
