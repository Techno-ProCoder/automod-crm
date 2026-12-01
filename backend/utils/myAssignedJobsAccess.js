/** Scope and access helpers for tier 1–3 (and others) on my-assigned job worker APIs. */

function getEffectiveTier(user) {
  const raw = Number(user?.tierLevel ?? user?.tier_level ?? 0);
  return raw === 11 ? 1 : raw;
}

/** Tier 1/2 (non-franchise) see assigned jobs company-wide; tier 3+ use location. */
function shouldScopeMyJobsByLocation(user) {
  if (user?.isScopedToLocation && (user.locationId ?? user.location_id)) {
    return true;
  }
  const tier = getEffectiveTier(user);
  return tier >= 3;
}

function getUserLocationId(user) {
  return user?.locationId ?? user?.location_id ?? null;
}

/** Apply location filter to a Supabase jobs query when appropriate. */
function applyMyJobsLocationScope(query, user) {
  if (!shouldScopeMyJobsByLocation(user)) {
    return query;
  }
  const loc = getUserLocationId(user);
  if (loc) {
    return query.eq("location_id", loc);
  }
  return query;
}

/** Apply location filter to a Postgres SQL jobs query (alias `j`). */
function applyMyJobsLocationScopeSql(sql, params, idx, user) {
  if (!shouldScopeMyJobsByLocation(user)) {
    return { sql, params, idx };
  }
  const loc = getUserLocationId(user);
  if (loc) {
    params.push(loc);
    return { sql: `${sql} AND j.location_id = $${idx}`, params, idx: idx + 1 };
  }
  return { sql, params, idx };
}

/** Tier 4/5/8 may operate on any step at their branch (existing behaviour). */
function isTier45LocationMatch(user, jobLocationId) {
  const tier = getEffectiveTier(user);
  if (tier !== 4 && tier !== 5 && tier !== 8) return false;
  const loc = getUserLocationId(user);
  return !!(loc && jobLocationId && String(loc) === String(jobLocationId));
}

module.exports = {
  getEffectiveTier,
  shouldScopeMyJobsByLocation,
  getUserLocationId,
  applyMyJobsLocationScope,
  applyMyJobsLocationScopeSql,
  isTier45LocationMatch,
};
