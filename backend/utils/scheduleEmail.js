/**
 * Staff schedule emails.
 *
 * Sends each Tier 4/5 staff member an email telling them their check-in /
 * check-out schedule for a given day, using the same Google Apps Script mail
 * transport as the job-status emails (utils/sendMailGoogleScript.js).
 *
 * Two triggers use this module:
 *   1. Daily auto-publish at 8 PM (staff's work-location timezone) — sends only
 *      new/changed schedules for the NEXT day (runScheduledScheduleEmails).
 *   2. Manual "Publish" button — sends the next day's schedule immediately to
 *      all in-scope staff, even if unchanged (emailSchedulesForDate forceAll).
 */

const { query, updateOne } = require("./pg");
const { sendEmailViaGoogleScript } = require("./sendMailGoogleScript");
const {
  DEFAULT_TIME_ZONE,
  formatYmdInTimeZone,
  getLocalHourMinute,
} = require("./attendanceTimezone");
const escapeHtml = require("./escapeHtml");

const PUBLISH_HOUR = 20; // 8 PM local time

function addDaysYmd(ymd, days) {
  const [y, m, d] = String(ymd).slice(0, 10).split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

function formatTime12(t) {
  if (!t) return "—";
  const s = String(t).slice(0, 5);
  const [hh, mm] = s.split(":").map(Number);
  if (Number.isNaN(hh)) return s;
  const ampm = hh >= 12 ? "PM" : "AM";
  const h12 = hh % 12 || 12;
  return `${String(h12).padStart(2, "0")}:${String(mm || 0).padStart(2, "0")} ${ampm}`;
}

function formatDateLong(ymd) {
  const s = String(ymd).slice(0, 10);
  const d = new Date(`${s}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return s;
  return d.toLocaleDateString("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function buildScheduleEmailHtml({ staffName, companyName, dateYmd, checkIn, checkOut, location, grace }) {
  const safeName = escapeHtml(staffName || "Team member");
  const safeCompany = escapeHtml(companyName || "Your workplace");
  const dateLabel = escapeHtml(formatDateLong(dateYmd));
  const checkInLabel = escapeHtml(formatTime12(checkIn));
  const checkOutLabel = escapeHtml(formatTime12(checkOut));
  const locationLabel = location ? escapeHtml(location) : "—";
  const graceLabel = grace != null ? `${escapeHtml(String(grace))} min` : "—";

  return `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"></head>
<body style="margin:0;padding:0;background:#f4f5f7;font-family:Arial,Helvetica,sans-serif;color:#1f2937;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f5f7;padding:24px 0;">
    <tr><td align="center">
      <table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;width:100%;background:#ffffff;border-radius:12px;overflow:hidden;box-shadow:0 1px 4px rgba(0,0,0,0.08);">
        <tr><td style="background:#FF7A00;padding:20px 28px;">
          <div style="font-size:18px;font-weight:700;color:#ffffff;">${safeCompany}</div>
          <div style="font-size:13px;color:#ffffff;opacity:0.9;">Work Schedule Notification</div>
        </td></tr>
        <tr><td style="padding:28px;">
          <p style="margin:0 0 12px;font-size:15px;">Hi ${safeName},</p>
          <p style="margin:0 0 20px;font-size:14px;line-height:1.5;color:#374151;">
            You have been scheduled to work on <strong>${dateLabel}</strong>. Please find your shift details below.
          </p>
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #e5e7eb;border-radius:8px;overflow:hidden;">
            <tr><td style="padding:12px 16px;background:#f9fafb;font-size:13px;color:#6b7280;width:45%;">Date</td><td style="padding:12px 16px;font-size:14px;font-weight:600;">${dateLabel}</td></tr>
            <tr><td style="padding:12px 16px;background:#f9fafb;font-size:13px;color:#6b7280;border-top:1px solid #e5e7eb;">Check-in time</td><td style="padding:12px 16px;font-size:14px;font-weight:600;border-top:1px solid #e5e7eb;">${checkInLabel}</td></tr>
            <tr><td style="padding:12px 16px;background:#f9fafb;font-size:13px;color:#6b7280;border-top:1px solid #e5e7eb;">Check-out time</td><td style="padding:12px 16px;font-size:14px;font-weight:600;border-top:1px solid #e5e7eb;">${checkOutLabel}</td></tr>
            <tr><td style="padding:12px 16px;background:#f9fafb;font-size:13px;color:#6b7280;border-top:1px solid #e5e7eb;">Work location</td><td style="padding:12px 16px;font-size:14px;font-weight:600;border-top:1px solid #e5e7eb;">${locationLabel}</td></tr>
            <tr><td style="padding:12px 16px;background:#f9fafb;font-size:13px;color:#6b7280;border-top:1px solid #e5e7eb;">Grace period</td><td style="padding:12px 16px;font-size:14px;font-weight:600;border-top:1px solid #e5e7eb;">${graceLabel}</td></tr>
          </table>
          <p style="margin:20px 0 0;font-size:13px;line-height:1.5;color:#6b7280;">
            Please check in on time. If you have any questions about your schedule, contact your manager.
          </p>
        </td></tr>
        <tr><td style="padding:16px 28px;background:#f9fafb;border-top:1px solid #e5e7eb;font-size:11px;color:#9ca3af;">
          This is an automated schedule notification. Please do not reply to this email.
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

/**
 * Carry a staff member's most recent schedule forward to `dateYmd`.
 *
 * For every active Tier 3/4/5/8 staff member who has a prior active schedule but
 * no row for `dateYmd`, insert a copy for that day (same time/location/grace).
 * This makes a once-assigned schedule persist to future days until it is edited.
 * A date that already has any row (saved or cleared) is left untouched so
 * explicit edits/clears always win. Terminated staff are excluded.
 *
 * @param {Object} opts
 * @param {string} [opts.companyId]
 * @param {string} [opts.locationId]
 * @param {boolean} [opts.locationIsNull]
 * @param {string} opts.dateYmd  Target date (YYYY-MM-DD).
 * @returns {Promise<{created:number}>}
 */
async function carryForwardSchedulesForDate({
  companyId = null,
  locationId = null,
  locationIsNull = false,
  dateYmd,
}) {
  if (!dateYmd) return { created: 0 };

  const conds = [
    "ss.is_active = true",
    "ss.schedule_date < $1",
    "s.tier_level IN (3, 4, 5, 8)",
    "COALESCE(LOWER(s.status), 'active') NOT IN ('inactive', 'deactivated')",
  ];
  const params = [dateYmd];
  let idx = 2;

  if (companyId) {
    conds.push(`ss.company_id = $${idx++}`);
    params.push(companyId);
  }
  if (locationIsNull) {
    conds.push("ss.location_id IS NULL");
  } else if (locationId) {
    conds.push(`ss.location_id = $${idx++}`);
    params.push(locationId);
  }

  const sql = `
    INSERT INTO staff_schedules
      (company_id, location_id, staff_id, schedule_date,
       check_in_time, check_out_time, grace_period_minutes, is_active, created_by)
    SELECT latest.company_id, latest.location_id, latest.staff_id, $1,
           latest.check_in_time, latest.check_out_time, latest.grace_period_minutes,
           true, latest.created_by
    FROM (
      SELECT DISTINCT ON (ss.staff_id)
        ss.company_id, ss.location_id, ss.staff_id,
        ss.check_in_time, ss.check_out_time, ss.grace_period_minutes, ss.created_by
      FROM staff_schedules ss
      JOIN staff s ON s.id = ss.staff_id
      WHERE ${conds.join(" AND ")}
      ORDER BY ss.staff_id, ss.schedule_date DESC, ss.id DESC
    ) latest
    WHERE NOT EXISTS (
      SELECT 1 FROM staff_schedules x
      WHERE x.staff_id = latest.staff_id AND x.schedule_date = $1
    )`;

  const { error, count } = await query(sql, params);
  if (error) throw error;
  return { created: count || 0 };
}

/**
 * Email the schedule for a specific date to matching staff.
 * @param {Object} opts
 * @param {string} [opts.companyId]      Restrict to one company.
 * @param {string} [opts.locationId]     Restrict to one work location.
 * @param {boolean} [opts.locationIsNull] Only schedules with no location.
 * @param {string} opts.dateYmd          Target schedule date (YYYY-MM-DD).
 * @param {boolean} [opts.forceAll]      Send even if already emailed/unchanged.
 * @returns {Promise<{sent:number, failed:number, total:number}>}
 */
async function emailSchedulesForDate({
  companyId = null,
  locationId = null,
  locationIsNull = false,
  dateYmd,
  forceAll = false,
}) {
  if (!dateYmd) return { sent: 0, failed: 0, total: 0 };

  const conds = [
    "ss.is_active = true",
    "s.email IS NOT NULL",
    "TRIM(s.email) <> ''",
    // Never email staff who are no longer schedulable/active, even if an older
    // schedule row for this date still exists (matches carryForward filters).
    "s.tier_level IN (3, 4, 5, 8)",
    "COALESCE(LOWER(s.status), 'active') NOT IN ('inactive', 'deactivated')",
  ];
  const params = [];
  let idx = 1;

  conds.push(`ss.schedule_date = $${idx++}`);
  params.push(dateYmd);

  if (companyId) {
    conds.push(`ss.company_id = $${idx++}`);
    params.push(companyId);
  }
  if (locationIsNull) {
    conds.push("ss.location_id IS NULL");
  } else if (locationId) {
    conds.push(`ss.location_id = $${idx++}`);
    params.push(locationId);
  }
  if (!forceAll) {
    conds.push("(ss.email_sent_at IS NULL OR ss.updated_at > ss.email_sent_at)");
  }

  const sql = `
    SELECT ss.id, ss.staff_id, ss.schedule_date, ss.check_in_time, ss.check_out_time,
           ss.grace_period_minutes,
           s.first_name, s.last_name, s.email,
           l.name AS location_name, l.branch_code,
           c.name AS company_name
    FROM staff_schedules ss
    JOIN staff s ON s.id = ss.staff_id
    LEFT JOIN locations l ON l.id = ss.location_id
    LEFT JOIN companies c ON c.id = ss.company_id
    WHERE ${conds.join(" AND ")}
    ORDER BY ss.staff_id`;

  const { data, error } = await query(sql, params);
  if (error) throw error;

  let sent = 0;
  let failed = 0;
  const rows = data || [];

  for (const row of rows) {
    const staffName = [row.first_name, row.last_name].filter(Boolean).join(" ") || "Team member";
    try {
      const html = buildScheduleEmailHtml({
        staffName,
        companyName: row.company_name,
        dateYmd: String(row.schedule_date).slice(0, 10),
        checkIn: row.check_in_time,
        checkOut: row.check_out_time,
        location: row.location_name || row.branch_code,
        grace: row.grace_period_minutes,
      });
      const subject = `Your work schedule for ${formatDateLong(row.schedule_date)}`;
      await sendEmailViaGoogleScript(row.email, subject, html);
      await updateOne(
        "staff_schedules",
        { email_sent_at: new Date().toISOString() },
        "id = $1",
        [row.id]
      );
      sent++;
    } catch (err) {
      failed++;
      console.error(
        `scheduleEmail: failed for staff ${row.staff_id} (${row.email}):`,
        err.message || err
      );
    }
  }

  return { sent, failed, total: rows.length };
}

/**
 * Daily poll (run every ~15 min). For each active location, when it is 8 PM in
 * that location's timezone, email the NEXT day's new/changed schedules to its
 * staff. Dedup across the 8 PM hour is handled by email_sent_at.
 */
async function runScheduledScheduleEmails() {
  const nowIso = new Date().toISOString();
  let totalSent = 0;
  let totalFailed = 0;

  const { data: locations, error } = await query(
    `SELECT id, company_id, COALESCE(NULLIF(TRIM(time_zone), ''), $1) AS tz
     FROM locations WHERE is_active = true`,
    [DEFAULT_TIME_ZONE]
  );
  if (error) throw error;

  for (const loc of locations || []) {
    const { hour } = getLocalHourMinute(nowIso, loc.tz);
    if (hour !== PUBLISH_HOUR) continue;
    const tomorrow = addDaysYmd(formatYmdInTimeZone(nowIso, loc.tz), 1);
    // Persist each staff's latest schedule to tomorrow so the email always goes
    // out with the carried-forward time until someone edits it.
    await carryForwardSchedulesForDate({
      companyId: loc.company_id,
      locationId: loc.id,
      dateYmd: tomorrow,
    });
    const r = await emailSchedulesForDate({
      companyId: loc.company_id,
      locationId: loc.id,
      dateYmd: tomorrow,
      forceAll: false,
    });
    totalSent += r.sent;
    totalFailed += r.failed;
  }

  // Schedules with no work location fall back to the default timezone.
  const { hour: defHour } = getLocalHourMinute(nowIso, DEFAULT_TIME_ZONE);
  if (defHour === PUBLISH_HOUR) {
    const tomorrow = addDaysYmd(formatYmdInTimeZone(nowIso, DEFAULT_TIME_ZONE), 1);
    await carryForwardSchedulesForDate({
      locationIsNull: true,
      dateYmd: tomorrow,
    });
    const r = await emailSchedulesForDate({
      locationIsNull: true,
      dateYmd: tomorrow,
      forceAll: false,
    });
    totalSent += r.sent;
    totalFailed += r.failed;
  }

  return { sent: totalSent, failed: totalFailed };
}

module.exports = {
  emailSchedulesForDate,
  carryForwardSchedulesForDate,
  runScheduledScheduleEmails,
  buildScheduleEmailHtml,
  addDaysYmd,
};
