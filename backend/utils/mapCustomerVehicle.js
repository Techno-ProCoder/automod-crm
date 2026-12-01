/**
 * Map a vehicles table row to the shape expected by customer list/detail APIs.
 * Handles alternate column names (e.g. license_plate) and preserves odometer 0.
 */
function mapVehicleForCustomerApi(row) {
  if (!row || typeof row !== "object") return null;

  const plate = row.plate ?? row.license_plate ?? null;

  const pickOdometer = () => {
    for (const key of ["odometer", "odometer_reading", "mileage"]) {
      const x = row[key];
      if (x === null || x === undefined || x === "") continue;
      const n = typeof x === "number" ? x : Number(String(x).replace(/,/g, ""));
      if (!Number.isNaN(n)) return n;
    }
    return null;
  };

  return {
    id: row.id ?? null,
    plate,
    model: row.model ?? row.make ?? null,
    year: row.year ?? row.model_year ?? null,
    color: row.color ?? row.vehicle_color ?? row.colour ?? null,
    vin: row.vin ?? row.vin_number ?? null,
    odometer: pickOdometer(),
  };
}

module.exports = { mapVehicleForCustomerApi };
