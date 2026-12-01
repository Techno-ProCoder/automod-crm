/**
 * Simple attendance filtering utilities based on in_time.
 * All day-range filtering uses in_time column (NOT created_at).
 */

function dayBoundsUTC(dateStr) {
  return {
    start: `${dateStr}T00:00:00.000Z`,
    end: `${dateStr}T23:59:59.999Z`,
  };
}

/**
 * Apply in_time day filter to a supabase query.
 * If day_start/day_end (UTC ISO) are in query params, use those (client-local-aware).
 * Else if date (YYYY-MM-DD) is present, use UTC day bounds.
 * Else default to last 30 days.
 */
function applyInTimeFilter(query, params = {}) {
  const { day_start, day_end, date } = params;

  if (day_start && day_end) {
    return query.gte("in_time", day_start).lte("in_time", day_end);
  }
  if (date && /^\d{4}-\d{2}-\d{2}$/.test(date)) {
    const b = dayBoundsUTC(date);
    return query.gte("in_time", b.start).lte("in_time", b.end);
  }
  const thirtyDaysAgo = new Date();
  thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
  return query.gte("in_time", thirtyDaysAgo.toISOString());
}

/**
 * Apply in_time day filter for stats (single day).
 * Returns the date string used for response labeling.
 */
function applyStatsFilter(query, params = {}) {
  const { day_start, day_end, date } = params;

  if (day_start && day_end) {
    return {
      query: query.gte("in_time", day_start).lte("in_time", day_end),
      statsForDate: date || null,
    };
  }
  if (date && /^\d{4}-\d{2}-\d{2}$/.test(date)) {
    const b = dayBoundsUTC(date);
    return {
      query: query.gte("in_time", b.start).lte("in_time", b.end),
      statsForDate: date,
    };
  }
  const today = new Date().toISOString().split("T")[0];
  const b = dayBoundsUTC(today);
  return {
    query: query.gte("in_time", b.start).lte("in_time", b.end),
    statsForDate: today,
  };
}

/**
 * Check for duplicate attendance on the same day (for mark attendance).
 * Uses in_time range from body params.
 */
function getDuplicateCheckBounds(body = {}) {
  const { day_start, day_end, date } = body;
  if (day_start && day_end) {
    return { start: day_start, end: day_end };
  }
  if (date && /^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return dayBoundsUTC(date);
  }
  return null;
}

/**
 * Get today bounds for a "today" query.
 * Prefers client-provided day_start/day_end, else server UTC today.
 */
function getTodayBounds(params = {}) {
  const { day_start, day_end } = params;
  if (day_start && day_end) {
    return { start: day_start, end: day_end };
  }
  const today = new Date().toISOString().split("T")[0];
  return dayBoundsUTC(today);
}

/**
 * Build parameterized in_time WHERE clauses for raw SQL.
 * Returns { clause: string, params: array, nextIndex: number }.
 */
function buildInTimeFilterSql(params = {}, startIndex = 1) {
  const { day_start, day_end, date } = params;
  let idx = startIndex;
  const sqlParams = [];

  if (day_start && day_end) {
    return {
      clause: `in_time >= $${idx++} AND in_time <= $${idx++}`,
      params: [day_start, day_end],
      nextIndex: idx,
      statsForDate: date || null,
    };
  }
  if (date && /^\d{4}-\d{2}-\d{2}$/.test(date)) {
    const b = dayBoundsUTC(date);
    return {
      clause: `in_time >= $${idx++} AND in_time <= $${idx++}`,
      params: [b.start, b.end],
      nextIndex: idx,
      statsForDate: date,
    };
  }
  const thirtyDaysAgo = new Date();
  thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
  return {
    clause: `in_time >= $${idx++}`,
    params: [thirtyDaysAgo.toISOString()],
    nextIndex: idx,
    statsForDate: null,
  };
}

/** Stats filter: single day window (today if no date). */
function buildStatsFilterSql(params = {}, startIndex = 1) {
  const { day_start, day_end, date } = params;
  let idx = startIndex;

  if (day_start && day_end) {
    return {
      clause: `in_time >= $${idx++} AND in_time <= $${idx++}`,
      params: [day_start, day_end],
      nextIndex: idx,
      statsForDate: date || null,
    };
  }
  if (date && /^\d{4}-\d{2}-\d{2}$/.test(date)) {
    const b = dayBoundsUTC(date);
    return {
      clause: `in_time >= $${idx++} AND in_time <= $${idx++}`,
      params: [b.start, b.end],
      nextIndex: idx,
      statsForDate: date,
    };
  }
  const today = new Date().toISOString().split("T")[0];
  const b = dayBoundsUTC(today);
  return {
    clause: `in_time >= $${idx++} AND in_time <= $${idx++}`,
    params: [b.start, b.end],
    nextIndex: idx,
    statsForDate: today,
  };
}

module.exports = {
  dayBoundsUTC,
  applyInTimeFilter,
  applyStatsFilter,
  getDuplicateCheckBounds,
  getTodayBounds,
  buildInTimeFilterSql,
  buildStatsFilterSql,
};
