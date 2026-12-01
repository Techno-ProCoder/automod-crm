import { isValidVehicleType } from "./vehicleTypes";
import { applyVehicleDraftField } from "./vehicleInputLimits";

export function normalizeVehicleDraftField(field, value) {
  if (field === "vehicle_type") return value;
  return applyVehicleDraftField(field, value);
}

/** Empty row for onboard / edit-customer “add vehicles” lists */
export function emptyVehicleDraft() {
  return {
    vehicle_type: "",
    model: "",
    year: "",
    plate: "",
    vin: "",
    color: "",
    odometer: "",
  };
}

/** Rows with both model and plate trimmed non-empty */
export function vehicleDraftsReadyToSave(rows) {
  if (!Array.isArray(rows)) return [];
  return rows.filter((r) => {
    const m = String(r?.model || "").trim();
    const p = String(r?.plate || "").trim();
    return m && p;
  });
}

/** Ensures each save-ready row has a valid vehicle type */
export function validateVehicleDraftsForSave(rows) {
  const ready = vehicleDraftsReadyToSave(rows);
  const missingType = ready.some((r) => !isValidVehicleType(r?.vehicle_type));
  if (missingType) {
    return { ok: false, message: "Please select vehicle type for each vehicle" };
  }
  return { ok: true, ready };
}
