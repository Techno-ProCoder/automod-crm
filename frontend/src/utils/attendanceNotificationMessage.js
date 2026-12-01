/**
 * Attendance session time display — matches Tier345AttendanceSessionBlock ("04:14 am").
 * Also replaces legacy {{at:ISO}} placeholders in stored notification messages.
 */

/** Same output as the attendance page session list (12h, padded hour, lowercase am/pm). */
export function formatAttendanceSessionTime(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";

  const h24 = d.getHours();
  const minutes = d.getMinutes();
  const ampm = h24 >= 12 ? "pm" : "am";
  const h12 = h24 % 12 || 12;
  return `${String(h12).padStart(2, "0")}:${String(minutes).padStart(2, "0")} ${ampm}`;
}

/**
 * Display check-in/out time as stored at the event (staff's local clock).
 * Prefers local_in_time / local_out_time so viewers in other timezones see the
 * same time as tier 1 admin tables and the attendance page.
 */
export function formatStoredAttendanceTime(iso, localTimeStr) {
  if (localTimeStr) return localTimeStr;
  return formatAttendanceSessionTime(iso);
}

const ATTENDANCE_TIME_TAG = /\{\{at:([^}]+)\}\}/g;

/** Replace {{at:ISO}} placeholders (legacy) or pass through plain messages. */
export function formatAttendanceNotificationMessage(message) {
  if (!message || typeof message !== "string") return message;
  return message.replace(ATTENDANCE_TIME_TAG, (_, iso) => formatAttendanceSessionTime(iso.trim()));
}
