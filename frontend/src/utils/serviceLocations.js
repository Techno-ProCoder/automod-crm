/**
 * Branch/service locations for jobs, bookings, and customer-facing flows.
 * Warehouses (is_warehouse) are inventory hubs — not valid job or service sites.
 */
export function isWarehouseLocation(location) {
  return Boolean(location?.is_warehouse);
}

export function filterServiceLocations(locations) {
  if (!Array.isArray(locations)) return [];
  return locations.filter((loc) => !isWarehouseLocation(loc));
}
