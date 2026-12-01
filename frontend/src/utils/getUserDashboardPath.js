/**
 * Resolve the CRM dashboard route for the current user tier.
 */
export function getUserDashboardPath(user) {
  const raw = user?.tierLevel ?? user?.tier_level;
  let tier = raw != null ? Number(raw) : NaN;

  if (!Number.isFinite(tier)) {
    const stored = localStorage.getItem("userTier");
    if (stored != null && stored !== "") tier = Number(stored);
  }

  if (tier === 0) return "/tier0/dashboard";
  if (tier === 11) return "/tier1a/dashboard";
  if (Number.isFinite(tier) && tier > 0) return `/tier${tier}/dashboard`;
  return "/pending-assignment";
}
