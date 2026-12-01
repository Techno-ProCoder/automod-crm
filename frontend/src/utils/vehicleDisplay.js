/** Normalize raw vehicle objects from API (mixed snake_case / camelCase / legacy columns). */

function firstNonEmptyString(...vals) {
  for (const x of vals) {
    if (x === null || x === undefined) continue;
    const s = String(x).trim();
    if (s !== "") return s;
  }
  return null;
}

function firstDefinedYear(...vals) {
  for (const x of vals) {
    if (x === null || x === undefined || x === "") continue;
    const n = typeof x === "number" ? x : parseInt(String(x), 10);
    if (!Number.isNaN(n)) return n;
  }
  return null;
}

/** Odometer: 0 is valid (do not use `||` which hides 0). */
function parseOdometer(v = {}) {
  const keys = ["odometer", "odometer_reading", "mileage"];
  for (const key of keys) {
    const x = v[key];
    if (x === null || x === undefined || x === "") continue;
    if (typeof x === "number" && !Number.isNaN(x)) return x;
    const n = Number(String(x).replace(/,/g, "").trim());
    if (!Number.isNaN(n)) return n;
  }
  return null;
}

/**
 * @param {Record<string, unknown>} raw
 * @returns {{ plate: string|null, model: string|null, year: number|null, color: string|null, vin: string|null, odometer: number|null }}
 */
/** Stable id for PUT /vehicles/:id (customer list may omit id for legacy job-derived rows). */
export function getVehicleRecordId(raw) {
  if (!raw || typeof raw !== "object") return null;
  const id = raw.id ?? raw.vehicle_id ?? raw.vehicleId;
  if (id === null || id === undefined || id === "") return null;
  return id;
}

export function normalizeVehicleRecord(raw) {
  if (!raw || typeof raw !== "object") {
    return {
      plate: null,
      model: null,
      year: null,
      color: null,
      vin: null,
      odometer: null,
      vehicle_type: null,
    };
  }
  return {
    vehicle_type: firstNonEmptyString(raw.vehicle_type, raw.vehicleType),
    plate: firstNonEmptyString(
      raw.plate,
      raw.license_plate,
      raw.licensePlate,
      raw.registration_number,
      raw.registrationNumber
    ),
    model: firstNonEmptyString(raw.model, raw.make),
    year: firstDefinedYear(raw.year, raw.model_year, raw.modelYear),
    color: firstNonEmptyString(raw.color, raw.vehicle_color, raw.vehicleColour, raw.colour),
    vin: firstNonEmptyString(raw.vin, raw.vin_number, raw.VIN),
    odometer: parseOdometer(raw),
  };
}

/**
 * @param {string|number|null|undefined} value
 * @param {string} [emptyLabel]
 */
export function formatVehicleDetailValue(value, emptyLabel = "N/A") {
  if (value === null || value === undefined) return emptyLabel;
  if (typeof value === "string" && value.trim() === "") return emptyLabel;
  if (typeof value === "number" && Number.isNaN(value)) return emptyLabel;
  return String(value);
}

/**
 * Parse "Make Model (Plate - Year)" or "(Plate - Color)" — split only on ` - `, not plate hyphens.
 */
export function parseVehicleStringParts(raw) {
  const str = String(raw || "").trim();
  if (!str) return null;

  const match = str.match(/^(.+?)\s*\(([^)]+)\)\s*$/);
  if (!match) {
    return { title: str, plate: null, color: null, year: null };
  }

  const title = match[1].trim();
  const inner = match[2].trim();

  if (inner.includes(" - ")) {
    const segments = inner.split(/\s+-\s+/);
    const plate = segments[0]?.trim() || "";
    const tail = segments.slice(1).map((s) => s.trim()).filter(Boolean);
    let color = null;
    let year = null;
    for (const seg of tail) {
      if (/^(19|20)\d{2}$/.test(seg)) year = seg;
      else if (!color) color = seg;
    }
    return { title, plate: plate || null, color, year };
  }

  return { title, plate: inner || null, color: null, year: null };
}

function colorFromJobDetails(job) {
  const raw = job?.details;
  if (raw == null) return null;
  let obj = raw;
  if (typeof raw === "string") {
    const s = raw.trim();
    if (!s.startsWith("{")) return null;
    try {
      obj = JSON.parse(s);
    } catch {
      return null;
    }
  }
  if (!obj || typeof obj !== "object") return null;
  return firstNonEmptyString(obj.vehicle_color, obj.vehicleColor, obj.color);
}

/** @returns {{ title: string, plate: string, color: string }} */
export function parseJobVehicleDetails(job) {
  const detailsColor = colorFromJobDetails(job);
  const parsed = parseVehicleStringParts(job?.vehicle);
  const v = job?.vehicles;

  let plate = firstNonEmptyString(job?.vehicle_plate, parsed?.plate) || "";
  let color = firstNonEmptyString(job?.vehicle_color, parsed?.color, detailsColor) || "";

  if (v && typeof v === "object") {
    const norm = normalizeVehicleRecord(v);
    plate = firstNonEmptyString(plate, norm.plate) || "";
    color = firstNonEmptyString(color, norm.color) || "";
  }

  const title =
    parsed?.title ||
    [v?.model, v?.year ? `(${v.year})` : null].filter(Boolean).join(" ") ||
    "—";

  return { title, plate, color };
}

/** Full plate with optional color: "MH12AB1234 (White)" */
export function formatVehiclePlateLine({ plate, color }) {
  const p = String(plate || "").trim();
  if (!p) return "";
  const c = String(color || "").trim();
  return c ? `${p} (${c})` : p;
}
