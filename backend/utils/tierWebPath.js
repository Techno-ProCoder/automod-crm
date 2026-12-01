/**
 * Frontend route prefixes by user tier_level (for notification action_link).
 */

function tierLevelToWebPrefix(tierLevel) {
  const t = Number(tierLevel);
  if (t === 11) return "tier1a";
  if (Number.isFinite(t) && t > 0) return `tier${t}`;
  return "tier1";
}

function tierLevelToLeadsAllottedPath(tierLevel) {
  return `/${tierLevelToWebPrefix(tierLevel)}/leads-allotted`;
}

function tierLevelToJobsPath(tierLevel, query = "") {
  const prefix = tierLevelToWebPrefix(tierLevel);
  const q = query ? (query.startsWith("?") ? query : `?${query}`) : "";
  return `/${prefix}/jobs${q}`;
}

function tierLevelToAttendancePath(tierLevel) {
  return `/${tierLevelToWebPrefix(tierLevel)}/attendance`;
}

function tierLevelToBillingPath(tierLevel) {
  return `/${tierLevelToWebPrefix(tierLevel)}/billing`;
}

function tierLevelToSchedulePath(tierLevel) {
  return `/${tierLevelToWebPrefix(tierLevel)}/schedule`;
}

function tierLevelToInventoryPath(tierLevel) {
  return `/${tierLevelToWebPrefix(tierLevel)}/inventory`;
}

function tierLevelToCustomersPath(tierLevel) {
  return `/${tierLevelToWebPrefix(tierLevel)}/customers`;
}

/**
 * Rewrite a stored notification action_link for the viewer's tier.
 * Handles legacy /tier5/... links, bare /jobs?jobId= paths, and /jobs/:id.
 */
function resolveNotificationActionLink(storedLink, viewerTierLevel) {
  if (!storedLink || typeof storedLink !== "string") return null;
  const trimmed = storedLink.trim();
  if (!trimmed) return null;

  const prefix = tierLevelToWebPrefix(viewerTierLevel);
  const viewerTier = Number(viewerTierLevel);
  // Tier 4 Customers route is disabled in the app
  const isDeadTier4Customers = (modulePath) =>
    viewerTier === 4 && /^\/customers([\/?#]|$)/i.test(modulePath);

  const withTier = trimmed.match(/^\/(tier1a|tier\d+)(\/.*)$/i);
  if (withTier) {
    if (isDeadTier4Customers(withTier[2])) return null;
    return `/${prefix}${withTier[2]}`;
  }

  const legacyJob = trimmed.match(/^\/jobs\/(\d+)\/?$/);
  if (legacyJob) {
    return tierLevelToJobsPath(viewerTierLevel, `jobId=${legacyJob[1]}`);
  }

  const bareModule = trimmed.match(
    /^\/(jobs|attendance|billing|inventory|schedule|customers|messages|notifications|staff|reports|performance)([\/?#].*)?$/i
  );
  if (bareModule) {
    const modulePath = `/${bareModule[1]}${bareModule[2] || ""}`;
    if (isDeadTier4Customers(modulePath)) return null;
    return `/${prefix}/${bareModule[1]}${bareModule[2] || ""}`;
  }

  return trimmed;
}

module.exports = {
  tierLevelToWebPrefix,
  tierLevelToLeadsAllottedPath,
  tierLevelToJobsPath,
  tierLevelToAttendancePath,
  tierLevelToBillingPath,
  tierLevelToSchedulePath,
  tierLevelToInventoryPath,
  tierLevelToCustomersPath,
  resolveNotificationActionLink,
};
