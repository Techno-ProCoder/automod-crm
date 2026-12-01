const { query } = require("./pg");

/** Columns that exist on public.vehicles — no migration required. */
const VEHICLE_SELECT = "id, customer_id, plate, model, year, color, vin, vehicle_type";

function parsePlateFromJobVehicle(vehicleStr) {
  if (!vehicleStr) return null;
  const match = String(vehicleStr).trim().match(/^(.+?)\s*\(([^)]+)\)\s*$/);
  if (!match) return null;
  const inner = match[2].trim();
  if (inner.includes(" - ")) return inner.split(/\s+-\s+/)[0].trim();
  return inner;
}

function normalizePlate(plate) {
  return String(plate || "")
    .trim()
    .toUpperCase()
    .replace(/[\s-]/g, "");
}

function attachVehicleToJob(job, vehicle) {
  if (!vehicle) return job;
  return {
    ...job,
    vehicle_color: vehicle.color || null,
    vehicle_plate: vehicle.plate || null,
    vehicles: {
      model: vehicle.model || null,
      year: vehicle.year || null,
      color: vehicle.color || null,
      plate: vehicle.plate || null,
      license_plate: vehicle.plate || null,
      plate_number: vehicle.plate || null,
      registration_number: vehicle.plate || null,
      vin: vehicle.vin || null,
      vehicle_type: vehicle.vehicle_type || null,
    },
  };
}

function pickBestVehicle(candidates, job) {
  if (!candidates?.length) return null;
  if (candidates.length === 1) return candidates[0];

  const jobCustomerId = job.customer_id || job.contact_id;
  if (jobCustomerId) {
    const forCustomer = candidates.filter((v) => v.customer_id === jobCustomerId);
    if (forCustomer.length === 1) return forCustomer[0];
    if (forCustomer.length > 1) return forCustomer[0];
  }

  return candidates[0];
}

/**
 * Enrich job list responses with plate/color from existing vehicles rows.
 * Uses bookings.vehicle_id and jobs.customer_id + parsed jobs.vehicle plate.
 */
async function resolveVehicleDetailsForJobs(jobs, companyId) {
  if (!jobs?.length || !companyId) return jobs;

  const bookingIds = [...new Set(jobs.map((j) => j.booking_id).filter(Boolean))];
  const bookingToVehicleId = {};

  if (bookingIds.length > 0) {
    const { data: bookings, error } = await query(
      `SELECT id, vehicle_id FROM bookings WHERE company_id = $1 AND id = ANY($2)`,
      [companyId, bookingIds]
    );

    if (error) {
      console.error("resolveVehicleDetailsForJobs bookings:", error);
    } else {
      for (const booking of bookings || []) {
        if (booking?.vehicle_id) bookingToVehicleId[booking.id] = booking.vehicle_id;
      }
    }
  }

  const vehicleIds = new Set(Object.values(bookingToVehicleId));

  const customerIds = [
    ...new Set(jobs.flatMap((j) => [j.customer_id, j.contact_id].filter(Boolean))),
  ];

  const parsedPlates = [
    ...new Set(jobs.map((j) => parsePlateFromJobVehicle(j.vehicle)).filter(Boolean)),
  ];

  const vehicleById = {};
  const vehiclesByCustomer = {};
  const vehiclesByNormalizedPlate = {};

  const loadVehicle = (vehicle) => {
    if (!vehicle?.id) return;
    vehicleById[vehicle.id] = vehicle;
    if (vehicle.customer_id) {
      if (!vehiclesByCustomer[vehicle.customer_id]) {
        vehiclesByCustomer[vehicle.customer_id] = [];
      }
      vehiclesByCustomer[vehicle.customer_id].push(vehicle);
    }
    const norm = normalizePlate(vehicle.plate);
    if (norm) {
      if (!vehiclesByNormalizedPlate[norm]) vehiclesByNormalizedPlate[norm] = [];
      vehiclesByNormalizedPlate[norm].push(vehicle);
    }
  };

  if (vehicleIds.size > 0) {
    const { data: vehicles, error } = await query(
      `SELECT ${VEHICLE_SELECT} FROM vehicles WHERE company_id = $1 AND id = ANY($2)`,
      [companyId, [...vehicleIds]]
    );

    if (error) {
      console.error("resolveVehicleDetailsForJobs vehicles by id:", error);
    } else {
      for (const vehicle of vehicles || []) loadVehicle(vehicle);
    }
  }

  if (customerIds.length > 0) {
    const { data: customerVehicles, error } = await query(
      `SELECT ${VEHICLE_SELECT} FROM vehicles WHERE company_id = $1 AND customer_id = ANY($2)`,
      [companyId, customerIds]
    );

    if (error) {
      console.error("resolveVehicleDetailsForJobs customer vehicles:", error);
    } else {
      for (const vehicle of customerVehicles || []) loadVehicle(vehicle);
    }
  }

  if (parsedPlates.length > 0) {
    const { data: plateVehicles, error } = await query(
      `SELECT ${VEHICLE_SELECT} FROM vehicles WHERE company_id = $1 AND plate = ANY($2)`,
      [companyId, parsedPlates]
    );

    if (error) {
      console.error("resolveVehicleDetailsForJobs plate lookup:", error);
    } else {
      for (const vehicle of plateVehicles || []) loadVehicle(vehicle);
    }
  }

  return jobs.map((job) => {
    let vehicle = null;

    if (job.booking_id && bookingToVehicleId[job.booking_id]) {
      vehicle = vehicleById[bookingToVehicleId[job.booking_id]] || null;
    }

    const parsedPlate = parsePlateFromJobVehicle(job.vehicle);
    const normPlate = normalizePlate(parsedPlate);

    if (!vehicle && normPlate && vehiclesByNormalizedPlate[normPlate]) {
      vehicle = pickBestVehicle(vehiclesByNormalizedPlate[normPlate], job);
    }

    if (!vehicle && job.customer_id) {
      const list = vehiclesByCustomer[job.customer_id] || [];
      if (parsedPlate) {
        vehicle = list.find((v) => normalizePlate(v.plate) === normPlate) || null;
      }
      if (!vehicle && list.length === 1) {
        vehicle = list[0];
      }
    }

    if (!vehicle && job.contact_id && job.contact_id !== job.customer_id) {
      const list = vehiclesByCustomer[job.contact_id] || [];
      if (parsedPlate) {
        vehicle = list.find((v) => normalizePlate(v.plate) === normPlate) || null;
      }
    }

    return attachVehicleToJob(job, vehicle);
  });
}

module.exports = { resolveVehicleDetailsForJobs };
