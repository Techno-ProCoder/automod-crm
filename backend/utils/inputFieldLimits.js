/**
 * Shared max lengths for API validation (customer + vehicle).
 * Keeps payloads bounded and aligned with frontend limits.
 */

const CUSTOMER = {
  NAME_MAX: 100,
  EMAIL_MAX: 254,
  ADDRESS_MAX: 500,
  /** E.164: max 15 digits total (country + national significant number) */
  PHONE_MAX_DIGITS: 15,
};

const VEHICLE = {
  MODEL_MAX: 50,
  PLATE_MAX: 20,
  VIN_MAX: 17,
  COLOR_MAX: 20,
};

const VEHICLE_TYPE_OPTIONS = ["Sedan", "Hatchback", "SUV", "Coupe", "Extended SUV"];

/** @returns {{ error?: string, vehicle_type?: string|null }} */
function normalizeVehicleType(value, { required = false } = {}) {
  if (value == null || String(value).trim() === "") {
    if (required) return { error: "Vehicle type is required" };
    return { vehicle_type: null };
  }
  const vehicle_type = String(value).trim();
  if (!VEHICLE_TYPE_OPTIONS.includes(vehicle_type)) {
    return {
      error: `Vehicle type must be one of: ${VEHICLE_TYPE_OPTIONS.join(", ")}`,
    };
  }
  return { vehicle_type };
}

function digitCount(s) {
  return String(s ?? "").replace(/\D/g, "").length;
}

function normalizeVin(vin) {
  if (vin == null || String(vin).trim() === "") return null;
  const s = String(vin)
    .replace(/[^a-zA-Z0-9]/g, "")
    .toUpperCase()
    .slice(0, VEHICLE.VIN_MAX);
  return s || null;
}

/** @returns {{ error?: string }} */
function validateCustomerStrings({ name, phone, email, address }) {
  if (name !== undefined && name != null && String(name).length > CUSTOMER.NAME_MAX) {
    return { error: `Name must be at most ${CUSTOMER.NAME_MAX} characters` };
  }
  if (
    phone !== undefined &&
    phone != null &&
    String(phone).trim() !== "" &&
    digitCount(phone) > CUSTOMER.PHONE_MAX_DIGITS
  ) {
    return { error: `Phone number must be at most ${CUSTOMER.PHONE_MAX_DIGITS} digits` };
  }
  if (email !== undefined && email != null && String(email).length > CUSTOMER.EMAIL_MAX) {
    return { error: `Email must be at most ${CUSTOMER.EMAIL_MAX} characters` };
  }
  if (
    address !== undefined &&
    address != null &&
    String(address).length > CUSTOMER.ADDRESS_MAX
  ) {
    return { error: `Address must be at most ${CUSTOMER.ADDRESS_MAX} characters` };
  }
  return {};
}

/** @returns {{ error?: string, vin?: string|null, model?: string, plate?: string, color?: string|null }} */
function normalizeCreateVehicleStrings(body) {
  const model = String(body.model ?? "").trim();
  const plate = String(body.plate ?? "").trim();
  const color =
    body.color == null || String(body.color).trim() === ""
      ? null
      : String(body.color).trim().slice(0, VEHICLE.COLOR_MAX);
  const vinNorm = normalizeVin(body.vin);

  if (model.length > VEHICLE.MODEL_MAX) {
    return { error: `Model must be at most ${VEHICLE.MODEL_MAX} characters` };
  }
  if (plate.length > VEHICLE.PLATE_MAX) {
    return { error: `Plate must be at most ${VEHICLE.PLATE_MAX} characters` };
  }
  return { model, plate, color, vin: vinNorm };
}

/** Clamp optional string fields on vehicle update */
function normalizeVehicleUpdatePatch(patch) {
  const next = { ...patch };
  if ("model" in patch && patch.model != null) {
    next.model = String(patch.model).trim().slice(0, VEHICLE.MODEL_MAX);
  }
  if ("plate" in patch && patch.plate != null) {
    next.plate = String(patch.plate).trim().slice(0, VEHICLE.PLATE_MAX);
  }
  if ("color" in patch) {
    next.color =
      patch.color == null || String(patch.color).trim() === ""
        ? null
        : String(patch.color).trim().slice(0, VEHICLE.COLOR_MAX);
  }
  if ("vin" in patch) {
    next.vin = normalizeVin(patch.vin);
  }
  if ("vehicle_type" in patch) {
    const typeNorm = normalizeVehicleType(patch.vehicle_type, { required: false });
    if (typeNorm.error) {
      return { error: typeNorm.error };
    }
    next.vehicle_type = typeNorm.vehicle_type;
  }
  return next;
}

module.exports = {
  CUSTOMER,
  VEHICLE,
  VEHICLE_TYPE_OPTIONS,
  validateCustomerStrings,
  normalizeCreateVehicleStrings,
  normalizeVehicleUpdatePatch,
  normalizeVehicleType,
  normalizeVin,
};
