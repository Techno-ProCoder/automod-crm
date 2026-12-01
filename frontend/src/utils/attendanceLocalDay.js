/**
 * Frontend attendance date utilities.
 * All conversions use the browser's local timezone.
 */

/**
 * Convert a local date (YYYY-MM-DD) to UTC ISO bounds for that calendar day.
 * Used for date filter params sent to backend.
 */
export function localDayToUtcBoundsISO(dateStr) {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return null;
  const [y, m, d] = dateStr.split("-").map(Number);
  const start = new Date(y, m - 1, d, 0, 0, 0, 0);
  const end = new Date(y, m - 1, d, 23, 59, 59, 999);
  return { start: start.toISOString(), end: end.toISOString() };
}

/** Inclusive local calendar range → UTC ISO bounds for API day_start / day_end. */
export function localDateRangeToUtcBoundsISO(startYmd, endYmd) {
  const start = startYmd || endYmd;
  const end = endYmd || startYmd;
  if (!start) return null;
  const from = localDayToUtcBoundsISO(start);
  const to = localDayToUtcBoundsISO(end);
  if (!from || !to) return null;
  return { start: from.start, end: to.end };
}

/** Today's date in the user's local calendar as YYYY-MM-DD. */
export function todayLocalDateStr() {
  const n = new Date();
  const y = n.getFullYear();
  const mo = String(n.getMonth() + 1).padStart(2, "0");
  const da = String(n.getDate()).padStart(2, "0");
  return `${y}-${mo}-${da}`;
}

/**
 * Convert local date + time strings to a UTC ISO string.
 * dateStr: "YYYY-MM-DD" from <input type="date">
 * timeStr: "HH:MM" from <input type="time"> (optional)
 * If timeStr is empty/null, uses midnight (00:00) of the local day.
 */
export function localDateTimeToISO(dateStr, timeStr) {
  if (!dateStr) return null;
  const [y, mo, d] = dateStr.split("-").map(Number);
  if (timeStr) {
    const parts = timeStr.split(":").map(Number);
    return new Date(y, mo - 1, d, parts[0], parts[1], 0, 0).toISOString();
  }
  return new Date(y, mo - 1, d, 0, 0, 0, 0).toISOString();
}

/**
 * Current local time as a human-readable string with seconds.
 * e.g. "10:00:15 AM" — stored in the DB so every viewer sees the same time.
 */
export function nowLocalTimeString() {
  const n = new Date();
  const h24 = n.getHours();
  const min = n.getMinutes();
  const sec = n.getSeconds();
  const ampm = h24 >= 12 ? "PM" : "AM";
  const h12 = h24 % 12 || 12;
  return `${String(h12).padStart(2, "0")}:${String(min).padStart(2, "0")}:${String(sec).padStart(2, "0")} ${ampm}`;
}

/**
 * Convert an HH:MM time-input value + a date into a local time string with seconds.
 * Used when admins mark attendance manually via a time picker.
 */
export function timeInputToLocalTimeString(timeStr) {
  if (!timeStr) return null;
  const parts = timeStr.split(":").map(Number);
  const h24 = parts[0] || 0;
  const min = parts[1] || 0;
  const ampm = h24 >= 12 ? "PM" : "AM";
  const h12 = h24 % 12 || 12;
  return `${String(h12).padStart(2, "0")}:${String(min).padStart(2, "0")}:00 ${ampm}`;
}
