/**
 * Sanitize user-supplied search text before it is interpolated into a
 * PostgREST/Supabase `.or()` / `.ilike()` filter string.
 *
 * PostgREST filter strings are NOT parameterized: characters like `,` `(` `)`
 * separate/group conditions, and `*` is treated as a wildcard. Interpolating
 * raw user input therefore allows "filter injection" (breaking out of the
 * intended ilike and adding arbitrary conditions). We strip those characters
 * plus the SQL LIKE wildcards (`%`, `_`) and backslash so the term can only be
 * used as a literal substring match.
 *
 * Callers should wrap the result themselves, e.g. `%${safe}%`.
 *
 * @param {*} input raw search value (usually req.query.search / req.query.q)
 * @returns {string} a filter-safe term (may be empty)
 */
function sanitizeSearchTerm(input) {
  if (input === null || input === undefined) return '';
  return String(input)
    .replace(/[,()*%\\_]/g, ' ') // strip filter/grammar + LIKE wildcard chars
    .replace(/\s+/g, ' ')
    .trim();
}

module.exports = { sanitizeSearchTerm };
