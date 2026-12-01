/** Canonical driver relocation stage names (between pre-job↔work and work↔post-job). */

export const DRIVER_TO_WORKSHOP_STEP_NAME = "MOVE TO WORKSHOP";
export const DRIVER_TO_PARKING_STEP_NAME = "RETURN TO PARKING";

export const DEFAULT_DRIVER_TO_WORKSHOP_STEPS = [
  {
    name: DRIVER_TO_WORKSHOP_STEP_NAME,
    staffId: null,
    assignmentMode: "staff",
    expertiseId: null,
    stageType: "driver_to_workshop",
  },
];

export const DEFAULT_DRIVER_TO_PARKING_STEPS = [
  {
    name: DRIVER_TO_PARKING_STEP_NAME,
    staffId: null,
    assignmentMode: "staff",
    expertiseId: null,
    stageType: "driver_to_parking",
  },
];

export function isDriverToWorkshopStepName(name) {
  const n = String(name || "")
    .toUpperCase()
    .replace(/\s+/g, " ")
    .trim();
  return n === DRIVER_TO_WORKSHOP_STEP_NAME || n.includes("MOVE TO WORKSHOP");
}

export function isDriverToParkingStepName(name) {
  const n = String(name || "")
    .toUpperCase()
    .replace(/\s+/g, " ")
    .trim();
  return n === DRIVER_TO_PARKING_STEP_NAME || n.includes("RETURN TO PARKING");
}

export function isDriverStepName(name) {
  return isDriverToWorkshopStepName(name) || isDriverToParkingStepName(name);
}

export function identifyDriverStageType(stageName) {
  if (isDriverToWorkshopStepName(stageName)) return "driver_to_workshop";
  if (isDriverToParkingStepName(stageName)) return "driver_to_parking";
  return null;
}
