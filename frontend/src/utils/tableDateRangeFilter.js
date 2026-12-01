/**
 * Client-side filters for list tables using <input type="date"> values (YYYY-MM-DD).
 */

/** Prefer created_at; fall back to legacy customer_created_at / updated_at. */
export function customerAddedTimestamp(customer) {
  if (!customer || typeof customer !== "object") return null;
  return customer.created_at || customer.customer_created_at || customer.updated_at || null;
}

/**
 * @param {string|Date|null|undefined} rawDate
 * @param {string} startYmd
 * @param {string} endYmd
 */
export function timestampInDateRange(rawDate, startYmd, endYmd) {
  if (!startYmd && !endYmd) return true;
  if (rawDate == null || rawDate === "") return false;
  const d = new Date(rawDate);
  if (Number.isNaN(d.getTime())) return false;
  if (startYmd) {
    const from = new Date(`${startYmd}T00:00:00`);
    if (d < from) return false;
  }
  if (endYmd) {
    const to = new Date(`${endYmd}T23:59:59.999`);
    if (d > to) return false;
  }
  return true;
}

/**
 * Normalize API date values (YYYY-MM-DD or ISO datetime) to a calendar day YYYY-MM-DD.
 * Prefers the string prefix so PG DATE → `…T00:00:00.000Z` keeps the intended day.
 * @param {string|Date|null|undefined} value
 * @returns {string} YYYY-MM-DD or ""
 */
export function toCalendarDay(value) {
  if (value == null || value === "") return "";
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return "";
    const y = value.getUTCFullYear();
    const m = String(value.getUTCMonth() + 1).padStart(2, "0");
    const d = String(value.getUTCDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }
  const raw = String(value).trim();
  const ymd = raw.includes("T") ? raw.split("T")[0] : raw.slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(ymd) ? ymd : "";
}

/** Local timezone today as YYYY-MM-DD (for card stats). */
export function localTodayYmd() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/**
 * Booking / schedule rows where the column is a calendar day (YYYY-MM-DD or ISO datetime).
 * @param {string|Date|null|undefined} dayYmd
 * @param {string} startYmd
 * @param {string} endYmd
 */
export function calendarDayInRange(dayYmd, startYmd, endYmd) {
  if (!startYmd && !endYmd) return true;
  const day = toCalendarDay(dayYmd);
  if (!day) return false;
  if (startYmd && day < startYmd) return false;
  if (endYmd && day > endYmd) return false;
  return true;
}

/** CSS class for filter toolbars — pair with CRM_FILTER_TOOLBAR_ROW on the same element. */
export const CRM_FILTER_TOOLBAR_CLASS = "crm-filter-toolbar-row";

/** Keeps search, date range, and status filters on one row (horizontal scroll on narrow viewports). */
export const CRM_FILTER_TOOLBAR_SINGLE_LINE = "crm-filter-toolbar-single-line";

/** One horizontal row: search + dropdowns + date range (wraps on small screens). */
export const CRM_FILTER_TOOLBAR_ROW = {
  display: "flex",
  alignItems: "center",
  gap: 12,
  flexWrap: "wrap",
  maxWidth: "100%",
};

/** Search grows first; shrinks so date inputs stay beside filters. */
export const CRM_FILTER_TOOLBAR_SEARCH_WRAP = {
  position: "relative",
  flex: "1 1 0",
  minWidth: 0,
};

/** From / To date pickers always side-by-side. */
export const CRM_FILTER_DATE_ROW = {
  display: "inline-flex",
  flexDirection: "row",
  alignItems: "center",
  gap: 6,
  flexWrap: "nowrap",
  flexShrink: 0,
};

/** Merge into `<input type="date" />` (overrides shared `select` width:100%). */
export function crmFilterDateInputStyle(extra = {}) {
  return {
    width: "auto",
    minWidth: "124px",
    maxWidth: "152px",
    flexShrink: 0,
    boxSizing: "border-box",
    ...extra,
  };
}
