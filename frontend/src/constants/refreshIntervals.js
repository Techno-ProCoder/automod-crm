/**
 * Polling intervals for live data refresh (ms), ordered by urgency.
 *
 * CRITICAL    — wallboards / command stations; job state must feel real-time
 * OPERATIONAL — active jobs, shop floor, drivers, messaging
 * STANDARD    — job boards (manager view), notification badges
 * RELAXED     — dashboards, inventory, billing, admin CRUD
 */
export const REFRESH_INTERVALS = {
  CRITICAL: 5000,
  OPERATIONAL: 10000,
  STANDARD: 15000,
  RELAXED: 20000,
};

/** Route prefixes that use faster layout-adjacent polling (see UnifiedLayout). */
export const ROUTE_REFRESH_INTERVALS = {
  "/tier7/": REFRESH_INTERVALS.CRITICAL,
};

export function getRefreshIntervalForPath(pathname = "") {
  for (const [prefix, ms] of Object.entries(ROUTE_REFRESH_INTERVALS)) {
    if (pathname.includes(prefix)) return ms;
  }
  return REFRESH_INTERVALS.RELAXED;
}
