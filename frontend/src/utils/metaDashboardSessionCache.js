/**
 * In-memory snapshot of the Meta dashboard bundle for the current SPA session.
 * Survives leaving the Meta page and returning; invalidated when the access token changes.
 */

let entry = null;

function tokenSignature(token) {
  if (!token || typeof token !== "string") return "";
  return `${token.length}:${token.slice(0, 24)}`;
}

export function readMetaDashboardBundle(token) {
  const sig = tokenSignature(token);
  if (!sig || !entry || entry.sig !== sig) return null;
  return entry.bundle;
}

export function writeMetaDashboardBundle(token, bundle) {
  const sig = tokenSignature(token);
  if (!sig || !bundle) return;
  entry = { sig, bundle };
}

export function clearMetaDashboardBundle() {
  entry = null;
}
