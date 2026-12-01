import { getApiPrefix } from "./apiPrefix";

function tierLevelToWebPrefix(tierLevel) {
  const t = Number(tierLevel);
  if (t === 11) return "tier1a";
  if (Number.isFinite(t) && t > 0) return `tier${t}`;
  return "tier1";
}

/**
 * Rewrite a stored notification action_link for the viewer's tier.
 */
export function resolveNotificationActionLink(storedLink, viewerTierLevel) {
  if (!storedLink || typeof storedLink !== "string") return null;
  const trimmed = storedLink.trim();
  if (!trimmed) return null;

  const prefix = tierLevelToWebPrefix(viewerTierLevel);
  const viewerTier = Number(viewerTierLevel);
  // Tier 4 Customers route is disabled in the app
  const isDeadTier4Customers = (modulePath) =>
    viewerTier === 4 && /^\/customers([\/?#]|$)/i.test(modulePath);

  // Legacy staff approval links → Staff page approvals tab
  if (/^\/tier1a\/staff-approvals?\/?(\?.*)?$/i.test(trimmed)) {
    return `/${prefix}/staff?tab=approvals`;
  }

  const withTier = trimmed.match(/^\/(tier1a|tier\d+)(\/.*)$/i);
  if (withTier) {
    if (isDeadTier4Customers(withTier[2])) return null;
    return `/${prefix}${withTier[2]}`;
  }

  const legacyJob = trimmed.match(/^\/jobs\/(\d+)\/?$/);
  if (legacyJob) {
    return `/${prefix}/jobs?jobId=${legacyJob[1]}`;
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

function tierLevelFromApiPrefix(prefix) {
  if (!prefix) return 1;
  if (prefix === "tier1a") return 11;
  const m = String(prefix).match(/^tier(\d+)$/);
  return m ? parseInt(m[1], 10) : 1;
}

export function getViewerTierLevel() {
  try {
    const userData = localStorage.getItem("userData");
    if (userData) {
      const user = JSON.parse(userData);
      const t = user.tier_level ?? user.tierLevel;
      if (t != null && t !== "") return Number(t);
    }
  } catch {
    /* ignore */
  }
  const stored = localStorage.getItem("userTier");
  if (stored != null && stored !== "") {
    const parsed = parseInt(stored, 10);
    if (!Number.isNaN(parsed)) return parsed;
  }
  return tierLevelFromApiPrefix(getApiPrefix());
}

/** Resolve action_link for the currently logged-in user's tier. */
export function resolveNotificationLinkForCurrentUser(storedLink) {
  return resolveNotificationActionLink(storedLink, getViewerTierLevel());
}
