const DEFAULT_TIME_ZONE = "Asia/Kolkata";

/** Parse stored display time, e.g. "08:00:00 PM" or "09:30:00 AM". */
function parseLocalTimeString(str) {
  if (!str || typeof str !== "string") return null;
  const match = str.trim().match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)$/i);
  if (!match) return null;

  let hour = Number(match[1]);
  const minute = Number(match[2]);
  const second = Number(match[3] ?? 0);
  const ampm = match[4].toUpperCase();

  if (
    !Number.isFinite(hour) ||
    !Number.isFinite(minute) ||
    !Number.isFinite(second) ||
    hour < 1 ||
    hour > 12 ||
    minute < 0 ||
    minute > 59 ||
    second < 0 ||
    second > 59
  ) {
    return null;
  }

  if (ampm === "PM" && hour !== 12) hour += 12;
  if (ampm === "AM" && hour === 12) hour = 0;

  return { hour, minute, second };
}

/**
 * Derive the UTC offset (ms) implied by pairing server in_time with stored local_in_time.
 * Each session keeps the timezone context from when the user checked in.
 */
function deriveOffsetMsFromStoredTime(inTimeIso, localInTimeStr) {
  const local = parseLocalTimeString(localInTimeStr);
  if (!local) return null;

  const utcDate = new Date(inTimeIso);
  if (Number.isNaN(utcDate.getTime())) return null;

  const utcSeconds =
    utcDate.getUTCHours() * 3600 + utcDate.getUTCMinutes() * 60 + utcDate.getUTCSeconds();
  const localSeconds = local.hour * 3600 + local.minute * 60 + local.second;

  let diffSeconds = localSeconds - utcSeconds;
  // Keep offset within plausible IANA ranges (-12h .. +14h), allowing date rollover.
  if (diffSeconds > 14 * 3600) diffSeconds -= 86400;
  if (diffSeconds < -12 * 3600) diffSeconds += 86400;

  return diffSeconds * 1000;
}

/** YYYY-MM-DD for a UTC instant using a fixed offset derived from stored local time. */
function formatYmdFromOffset(isoTimestamp, offsetMs) {
  const shifted = new Date(new Date(isoTimestamp).getTime() + offsetMs);
  const year = shifted.getUTCFullYear();
  const month = String(shifted.getUTCMonth() + 1).padStart(2, "0");
  const day = String(shifted.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/** Local hour/minute for a UTC instant using a fixed offset derived from stored local time. */
function getLocalHourMinuteFromOffset(isoTimestamp, offsetMs) {
  const shifted = new Date(new Date(isoTimestamp).getTime() + offsetMs);
  return { hour: shifted.getUTCHours(), minute: shifted.getUTCMinutes() };
}

/** Last millisecond of a calendar day for a fixed offset derived from stored local time. */
function endOfLocalDayUtcIsoFromOffset(ymd, offsetMs) {
  const [year, month, day] = ymd.split("-").map(Number);
  if (!year || !month || !day) {
    throw new Error(`Invalid ymd: ${ymd}`);
  }

  const startOfNextLocalDayUtc = Date.UTC(year, month - 1, day + 1, 0, 0, 0, 0) - offsetMs;
  return new Date(startOfNextLocalDayUtc - 1).toISOString();
}

/**
 * Resolve how to evaluate end-of-day for an open session.
 * Prefers stored local_in_time + in_time; falls back to location IANA timezone.
 */
function resolveAutoCheckoutContext(inTimeIso, localInTime, timeZone) {
  const offsetMs =
    localInTime && String(localInTime).trim()
      ? deriveOffsetMsFromStoredTime(inTimeIso, localInTime)
      : null;

  if (offsetMs != null) {
    const inYmd = formatYmdFromOffset(inTimeIso, offsetMs);
    return {
      source: "stored_local_time",
      offsetMs,
      inYmd,
      timeZone: null,
    };
  }

  const tz = timeZone && String(timeZone).trim() ? timeZone : DEFAULT_TIME_ZONE;
  return {
    source: "location_timezone",
    offsetMs: null,
    inYmd: formatYmdInTimeZone(inTimeIso, tz),
    timeZone: tz,
  };
}

/** YYYY-MM-DD for a UTC instant in the given IANA timezone (business calendar day). */
function formatYmdInTimeZone(isoTimestamp, timeZone) {
  const tz = timeZone && String(timeZone).trim() ? timeZone : DEFAULT_TIME_ZONE;
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: tz,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date(isoTimestamp));
  } catch (_e) {
    return new Date(isoTimestamp).toISOString().split("T")[0];
  }
}

/** Local hour (0–23) and minute for a UTC instant in IANA timezone. */
function getLocalHourMinute(isoTimestamp, timeZone) {
  const tz = timeZone && String(timeZone).trim() ? timeZone : DEFAULT_TIME_ZONE;
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).formatToParts(new Date(isoTimestamp));
    const hour = Number(parts.find((p) => p.type === "hour")?.value ?? 0);
    const minute = Number(parts.find((p) => p.type === "minute")?.value ?? 0);
    return { hour, minute };
  } catch (_e) {
    const d = new Date(isoTimestamp);
    return { hour: d.getUTCHours(), minute: d.getUTCMinutes() };
  }
}

/**
 * Last millisecond of a calendar day (YYYY-MM-DD) in IANA timezone, as UTC ISO string.
 */
function endOfLocalDayUtcIso(ymd, timeZone) {
  const tz = timeZone && String(timeZone).trim() ? timeZone : DEFAULT_TIME_ZONE;
  const [year, month, day] = ymd.split("-").map(Number);
  if (!year || !month || !day) {
    throw new Error(`Invalid ymd: ${ymd}`);
  }

  let low = Date.UTC(year, month - 1, day - 1, 0, 0, 0, 0);
  let high = Date.UTC(year, month - 1, day + 2, 0, 0, 0, 0);

  while (high - low > 1) {
    const mid = Math.floor((low + high) / 2);
    const midYmd = formatYmdInTimeZone(new Date(mid).toISOString(), tz);
    if (midYmd <= ymd) {
      low = mid;
    } else {
      high = mid;
    }
  }

  return new Date(high - 1).toISOString();
}

/**
 * Whether an open check-in should be auto-checked-out (end of local check-in day reached).
 * Uses stored local_in_time when available so India 8 PM and Canada 9:30 AM on the same
 * UTC instant each get their own end-of-day countdown.
 */
function shouldAutoCheckoutSession(inTimeIso, nowIso, timeZone, localInTime) {
  const ctx = resolveAutoCheckoutContext(inTimeIso, localInTime, timeZone);

  const nowYmd =
    ctx.offsetMs != null
      ? formatYmdFromOffset(nowIso, ctx.offsetMs)
      : formatYmdInTimeZone(nowIso, ctx.timeZone);

  if (nowYmd > ctx.inYmd) return true;
  if (nowYmd < ctx.inYmd) return false;

  const { hour, minute } =
    ctx.offsetMs != null
      ? getLocalHourMinuteFromOffset(nowIso, ctx.offsetMs)
      : getLocalHourMinute(nowIso, ctx.timeZone);

  return hour > 23 || (hour === 23 && minute >= 59);
}

function getAutoCheckoutOutTime(inTimeIso, localInTime, timeZone) {
  const ctx = resolveAutoCheckoutContext(inTimeIso, localInTime, timeZone);
  const outIso =
    ctx.offsetMs != null
      ? endOfLocalDayUtcIsoFromOffset(ctx.inYmd, ctx.offsetMs)
      : endOfLocalDayUtcIso(ctx.inYmd, ctx.timeZone);

  return { ...ctx, outIso };
}

module.exports = {
  DEFAULT_TIME_ZONE,
  parseLocalTimeString,
  deriveOffsetMsFromStoredTime,
  formatYmdFromOffset,
  getLocalHourMinuteFromOffset,
  endOfLocalDayUtcIsoFromOffset,
  resolveAutoCheckoutContext,
  formatYmdInTimeZone,
  getLocalHourMinute,
  endOfLocalDayUtcIso,
  shouldAutoCheckoutSession,
  getAutoCheckoutOutTime,
};
