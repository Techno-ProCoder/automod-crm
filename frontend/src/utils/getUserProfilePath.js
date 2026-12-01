/**
 * Resolve the CRM profile route for the current user tier.
 */
export function getUserProfilePath(user) {
  const raw = user?.tierLevel ?? user?.tier_level;
  let tier = raw != null ? Number(raw) : NaN;

  if (!Number.isFinite(tier)) {
    const stored = localStorage.getItem("userTier");
    if (stored != null && stored !== "") tier = Number(stored);
  }

  if (tier === 0) return "/profile";
  if (tier === 11) return "/tier1a/profile";
  if (Number.isFinite(tier) && tier > 0) return `/tier${tier}/profile`;
  return "/profile";
}
