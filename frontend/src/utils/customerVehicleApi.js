import { getApiPrefix } from "./apiPrefix";
import { sanitizeVinInput } from "./vehicleInputLimits";

export function getVehiclesPostUrl() {
  const API_URL = import.meta.env.VITE_API_URL || "http://localhost:5000/api";
  const prefix = getApiPrefix();
  if (prefix === "tier3") return `${API_URL}/tier3/vehicles`;
  return `${API_URL}/vehicles`;
}

/** PUT /vehicles/:id or /tier3/vehicles/:id */
export function getVehicleResourceUrl(vehicleId) {
  const base = getVehiclesPostUrl();
  return `${base.replace(/\/$/, "")}/${vehicleId}`;
}

/**
 * Update an existing vehicle row (tier1/tier2 use /api/vehicles; tier3 uses /api/tier3/vehicles).
 * @returns {Promise<object>} updated vehicle from API
 */
export async function updateExistingVehicle(vehicleId, fields) {
  const model = String(fields.model || "").trim();
  const plate = String(fields.plate || "").trim();
  if (!model || !plate) {
    throw new Error("Model and plate are required");
  }
  const token = localStorage.getItem("accessToken");
  const url = getVehicleResourceUrl(vehicleId);
  const yearRaw = fields.year;
  const odoRaw = fields.odometer;
  const body = {
    model,
    plate,
    year: yearRaw === "" || yearRaw == null ? null : Number(String(yearRaw).trim()),
    vin:
      fields.vin == null || String(fields.vin).trim() === ""
        ? null
        : sanitizeVinInput(fields.vin) || null,
    color: fields.color ? String(fields.color).trim() : null,
    vehicle_type: fields.vehicle_type ? String(fields.vehicle_type).trim() : null,
    odometer:
      odoRaw === "" || odoRaw == null
        ? null
        : Number(String(odoRaw).replace(/,/g, "").trim()),
  };
  if (body.year != null && Number.isNaN(body.year)) {
    throw new Error("Invalid year");
  }
  if (body.odometer != null && Number.isNaN(body.odometer)) {
    throw new Error("Invalid odometer");
  }
  const res = await fetch(url, {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
  });
  let data;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  if (!res.ok) {
    const msg = data?.message || data?.error || "Failed to update vehicle";
    throw new Error(msg);
  }
  return data?.vehicle ?? data;
}

/**
 * POST each vehicle row (model + plate required) for an existing customer.
 * @param {string|number} customerId
 * @param {Array<{model, year, plate, vin, color, odometer, locationId?}>} vehicleRows
 * @param {string|null|undefined} defaultLocationId applied when row has no locationId
 */
export async function postNewVehiclesForCustomer(customerId, vehicleRows, defaultLocationId) {
  const url = getVehiclesPostUrl();
  const token = localStorage.getItem("accessToken");
  const ready = (vehicleRows || []).filter((r) => {
    const m = String(r?.model || "").trim();
    const p = String(r?.plate || "").trim();
    return m && p;
  });
  for (const v of ready) {
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({
        customer_id: customerId,
        model: String(v.model).trim(),
        year: v.year === "" || v.year == null ? null : v.year,
        plate: String(v.plate).trim(),
        vin:
          v.vin == null || String(v.vin).trim() === ""
            ? null
            : sanitizeVinInput(v.vin) || null,
        color: v.color ? String(v.color).trim() : null,
        vehicle_type: v.vehicle_type ? String(v.vehicle_type).trim() : null,
        odometer: v.odometer === "" || v.odometer == null ? null : v.odometer,
        location_id: v.locationId || defaultLocationId || null,
      }),
    });
    if (!res.ok) {
      let msg = "Failed to create vehicle";
      try {
        const err = await res.json();
        msg = err.message || err.error?.message || msg;
      } catch {
        /* ignore */
      }
      throw new Error(msg);
    }
  }
}
