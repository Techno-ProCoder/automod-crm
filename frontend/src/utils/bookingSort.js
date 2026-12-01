import { localTodayYmd, toCalendarDay } from "./tableDateRangeFilter";

/**
 * Sort key from booking date + time (most recent should sort highest).
 */
export function bookingSortTimestamp(b) {
  const datePart = toCalendarDay(b.date) || String(b.date || "").split("T")[0];
  let timePart = String(b.time_slot || "00:00").slice(0, 8);
  if (!timePart.includes(":")) timePart = "00:00";
  const [hRaw, mRaw] = timePart.split(":");
  const h = Number.parseInt(hRaw, 10);
  const m = Number.parseInt(mRaw, 10);
  const hh = Number.isFinite(h) ? Math.min(Math.max(h, 0), 23) : 0;
  const mm = Number.isFinite(m) ? Math.min(Math.max(m, 0), 59) : 0;
  const iso = `${datePart}T${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}:00`;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : 0;
}

/** Newest bookings first */
export function sortBookingsNewestFirst(a, b) {
  return bookingSortTimestamp(b) - bookingSortTimestamp(a);
}

/** Display booking/appointment date as DD/MM/YYYY (no timezone shift). */
export function formatBookingDateDdMmYyyy(value) {
  const ymd = toCalendarDay(value);
  if (!ymd) return value ? String(value) : "N/A";
  const [y, m, d] = ymd.split("-");
  return `${d}/${m}/${y}`;
}

/** Stats for Booking Dashboard cards from the full bookings list. */
export function countBookingStats(bookings) {
  const today = localTodayYmd();
  let todayCount = 0;
  let upcoming = 0;
  let completed = 0;
  for (const b of bookings || []) {
    const day = toCalendarDay(b.date);
    if (day === today) todayCount += 1;
    if (day && day > today) upcoming += 1;
    const status = String(b.status || "").toLowerCase();
    if (status === "completed" || status === "done") completed += 1;
  }
  return { todayCount, upcoming, completed };
}
