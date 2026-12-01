import { getApiPrefix } from "./apiPrefix";
import { sanitizeVinInput } from "./vehicleInputLimits";

function vehiclesPostUrl() {
  const API_URL = import.meta.env.VITE_API_URL || "http://localhost:5000/api";
  const prefix = getApiPrefix();
  if (prefix === "tier3") return `${API_URL}/tier3/vehicles`;
  return `${API_URL}/vehicles`;
}

/**
 * POST each vehicle to the tier-appropriate vehicles API.
 * @param {string|number} customerId
 * @param {Array<{model:string,plate:string,year?:string,vin?:string,color?:string,odometer?:string}>} rows — only rows with model+plate are sent
 * @param {string|null|undefined} defaultLocationId
 */
export async function postVehiclesForCustomer(customerId, rows, defaultLocationId) {
  const token = localStorage.getItem("accessToken");
  const url = vehiclesPostUrl();
  const headers = {
    "Content-Type": "application/json",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };

  const list = (Array.isArray(rows) ? rows : []).filter((r) => {
    const m = String(r?.model || "").trim();
    const p = String(r?.plate || "").trim();
    return m && p;
  });

  for (const v of list) {
    const body = {
      customer_id: customerId,
      model: String(v.model).trim(),
      plate: String(v.plate).trim(),
      year: v.year === "" || v.year == null ? null : v.year,
      vin:
        v.vin == null || String(v.vin).trim() === ""
          ? null
          : sanitizeVinInput(v.vin) || null,
      color: v.color ? String(v.color).trim() : null,
      vehicle_type: v.vehicle_type ? String(v.vehicle_type).trim() : null,
      odometer: v.odometer === "" || v.odometer == null ? null : v.odometer,
      location_id:
        v.locationId != null && String(v.locationId).trim() !== ""
          ? v.locationId
          : defaultLocationId != null && String(defaultLocationId).trim() !== ""
            ? defaultLocationId
            : null,
    };

    const res = await fetch(url, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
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
