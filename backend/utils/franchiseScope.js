/**
 * Franchise Scoping Utility
 *
 * Scoping is based on the login person's location and locations.is_franchise:
 * - If the user has a location AND that location has is_franchise = true (in DB),
 *   then isScopedToLocation is true and all Tier 1 data (jobs, customers, invoices,
 *   staff, etc.) must be filtered by that location_id.
 * - Otherwise (no location or location.is_franchise = false), no location filter.
 *
 * Usage in controllers:
 *   const { scopeQuery, scopeQueryByField, isFranchiseScoped } = require('../../utils/franchiseScope');
 *
 *   query = scopeQuery(query, req.user);
 *   if (isFranchiseScoped(req.user)) { ... }
 */
function isFranchiseScoped(user) {
  return !!(user && user.isScopedToLocation && user.locationId);
}

/**
 * Applies franchise location scoping to a Supabase query.
 * If the user is franchise-scoped, adds .eq('location_id', locationId).
 * Otherwise returns the query unchanged.
 * 
 * @param {object} query - Supabase query builder
 * @param {object} user - req.user object from auth middleware
 * @param {string} [field='location_id'] - The column name to filter on
 * @returns {object} The scoped query
 */
function scopeQuery(query, user, field = 'location_id') {
  if (isFranchiseScoped(user)) {
    return query.eq(field, user.locationId);
  }
  return query;
}

/**
 * Same as scopeQuery but with explicit field name parameter for clarity
 */
function scopeQueryByField(query, user, field) {
  return scopeQuery(query, user, field);
}

/**
 * Gets the franchise location ID for a user, or null if not franchise-scoped
 */
function getFranchiseLocationId(user) {
  if (isFranchiseScoped(user)) {
    return user.locationId;
  }
  return null;
}

/** Append `AND location_id = $n` for franchise-scoped users (Postgres SQL builders). */
function appendSqlLocationScope(parts, params, user, field = "location_id", alias = "") {
  if (!isFranchiseScoped(user)) return;
  const col = alias ? `${alias}.${field}` : field;
  params.push(user.locationId);
  parts.push(`${col} = $${params.length}`);
}

module.exports = {
  isFranchiseScoped,
  scopeQuery,
  scopeQueryByField,
  getFranchiseLocationId,
  appendSqlLocationScope,
};
