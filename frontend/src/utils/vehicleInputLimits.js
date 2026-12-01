/** Max lengths aligned with UI and API validation */
export const VEHICLE_FIELD_MAX = {
  MODEL: 50,
  PLATE: 20,
  VIN: 17,
  COLOR: 20,
  YEAR_DIGITS: 4,
  ODOMETER_DIGITS: 10,
};

/** Standard VIN: A–Z and 0–9 only, uppercase, max 17 (ISO 3779). */
export function sanitizeVinInput(value) {
  return String(value ?? "")
    .replace(/[^a-zA-Z0-9]/g, "")
    .toUpperCase()
    .slice(0, VEHICLE_FIELD_MAX.VIN);
}

export function sanitizeYearInput(value) {
  return String(value ?? "")
    .replace(/\D/g, "")
    .slice(0, VEHICLE_FIELD_MAX.YEAR_DIGITS);
}

export function sanitizeOdometerInput(value) {
  return String(value ?? "")
    .replace(/\D/g, "")
    .slice(0, VEHICLE_FIELD_MAX.ODOMETER_DIGITS);
}

/** Normalize one field when editing onboard / add-vehicle drafts */
export function applyVehicleDraftField(field, raw) {
  switch (field) {
    case "vin":
      return sanitizeVinInput(raw);
    case "year":
      return sanitizeYearInput(raw);
    case "odometer":
      return sanitizeOdometerInput(raw);
    case "model":
      return String(raw ?? "").slice(0, VEHICLE_FIELD_MAX.MODEL);
    case "plate":
      return String(raw ?? "").slice(0, VEHICLE_FIELD_MAX.PLATE);
    case "color":
      return String(raw ?? "").slice(0, VEHICLE_FIELD_MAX.COLOR);
    default:
      return raw;
  }
}
