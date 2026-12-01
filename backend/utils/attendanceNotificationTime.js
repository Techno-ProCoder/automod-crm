/**
 * Format attendance clock times for notifications (matches attendance page: "04:14 am").
 * Uses client timezone offset when provided (X-Client-Timezone-Offset header).
 */

function parseClientTimezoneOffset(req) {
  const raw =
    req?.headers?.["x-client-timezone-offset"] ??
    req?.body?.client_timezone_offset ??
    null;
  if (raw === undefined || raw === null || raw === "") return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

/**
 * @param {string} isoString - UTC ISO timestamp (attendance in_time / out_time)
 * @param {number|null} timezoneOffsetMinutes - from Date.getTimezoneOffset() (e.g. -330 for IST)
 */
function formatAttendanceSessionTime(isoString, timezoneOffsetMinutes = null) {
  if (!isoString) return "—";
  const utcMs = new Date(isoString).getTime();
  if (Number.isNaN(utcMs)) return "—";

  let h24;
  let minutes;

  if (timezoneOffsetMinutes != null) {
    const local = new Date(utcMs - timezoneOffsetMinutes * 60 * 1000);
    h24 = local.getUTCHours();
    minutes = local.getUTCMinutes();
  } else {
    const d = new Date(isoString);
    h24 = d.getHours();
    minutes = d.getMinutes();
  }

  const ampm = h24 >= 12 ? "pm" : "am";
  const h12 = h24 % 12 || 12;
  return `${String(h12).padStart(2, "0")}:${String(minutes).padStart(2, "0")} ${ampm}`;
}

module.exports = {
  parseClientTimezoneOffset,
  formatAttendanceSessionTime,
};
