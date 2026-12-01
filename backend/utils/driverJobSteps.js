/** Canonical driver relocation stage names (between pre-job↔work and work↔post-job). */

const DRIVER_TO_WORKSHOP_STEP_NAME = "MOVE TO WORKSHOP";
const DRIVER_TO_PARKING_STEP_NAME = "RETURN TO PARKING";

function normaliseStepName(name) {
  return String(name || "")
    .toUpperCase()
    .replace(/\s+/g, " ")
    .trim();
}

function isDriverToWorkshopStepName(name) {
  const n = normaliseStepName(name);
  return n === DRIVER_TO_WORKSHOP_STEP_NAME || n.includes("MOVE TO WORKSHOP");
}

function isDriverToParkingStepName(name) {
  const n = normaliseStepName(name);
  return n === DRIVER_TO_PARKING_STEP_NAME || n.includes("RETURN TO PARKING");
}

function isDriverStepName(name) {
  return isDriverToWorkshopStepName(name) || isDriverToParkingStepName(name);
}

function findDriverStage(stages, predicate) {
  if (!Array.isArray(stages)) return { index: -1, stage: null };
  const index = stages.findIndex((s) => s && predicate(s.name));
  return { index, stage: index >= 0 ? stages[index] : null };
}

function markDriverStageCompleted(stages, predicate, meta = {}) {
  if (!Array.isArray(stages)) return stages;
  const next = stages.map((stage) => {
    if (!stage || !predicate(stage.name)) return stage;
    const now = meta.at || new Date().toISOString();
    return {
      ...stage,
      status: "Completed",
      completed_at: stage.completed_at || now,
      started_at: stage.started_at || now,
      completed_by_staff_id: meta.staffId ?? stage.completed_by_staff_id ?? null,
      completed_by_name: meta.staffName ?? stage.completed_by_name ?? null,
    };
  });
  return next;
}

function parseJobDetails(details) {
  if (!details) return {};
  if (typeof details === "object") return { ...details };
  try {
    return JSON.parse(details) || {};
  } catch {
    return {};
  }
}

function appendRelocationLog(details, entry) {
  const parsed = parseJobDetails(details);
  const log = Array.isArray(parsed.relocation_log) ? [...parsed.relocation_log] : [];
  log.push(entry);
  parsed.relocation_log = log.slice(-50);
  return parsed;
}

/**
 * Vehicle must be at workshop before service work when a MOVE TO WORKSHOP stage exists.
 * @deprecated Driver relocation is optional and must not gate service work. Always returns null.
 */
function assertDriverToWorkshopDone(_job) {
  return null;
}

/**
 * Vehicle should be back at parking before post-job when a RETURN TO PARKING stage exists.
 * @deprecated Driver relocation is optional and must not gate post-job work. Always returns null.
 */
function assertDriverToParkingDone(_job) {
  return null;
}

function areServiceStagesCompleted(job) {
  if (!Array.isArray(job?.stages)) return false;
  const serviceStages = job.stages.filter((s) => {
    if (!s?.name) return false;
    if (isDriverStepName(s.name)) return false;
    const upper = String(s.name).toUpperCase();
    if (upper.startsWith("RECEIVED") || upper.startsWith("INSPECTION")) return false;
    if (
      upper.includes("READY FOR PICKUP") ||
      upper.includes("PICKUP") ||
      upper.includes("PAYMENT") ||
      upper.includes("DELIVERY") ||
      upper.includes("RE-IMAGE") ||
      upper.includes("REIMAGE")
    ) {
      return false;
    }
    return upper.includes("—") || upper.includes(" - ") || upper.includes(" – ");
  });
  if (serviceStages.length === 0) return false;
  return serviceStages.every((s) => {
    const status = String(s.status || "").toLowerCase();
    return status === "completed" || status === "done";
  });
}

module.exports = {
  DRIVER_TO_WORKSHOP_STEP_NAME,
  DRIVER_TO_PARKING_STEP_NAME,
  isDriverToWorkshopStepName,
  isDriverToParkingStepName,
  isDriverStepName,
  findDriverStage,
  markDriverStageCompleted,
  parseJobDetails,
  appendRelocationLog,
  assertDriverToWorkshopDone,
  assertDriverToParkingDone,
  areServiceStagesCompleted,
};
