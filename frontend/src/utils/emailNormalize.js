/**
 * Canonical email normalization for LOGIN identity (mirrors backend utils/emailNormalize.js).
 *
 * Gmail ignores dots in the local part and treats "+tag" as a subaddress, so
 * "j.a.y@gmail.com", "jay@gmail.com" and "jay+x@gmail.com" all map to the SAME
 * account. We canonicalize to the dotless, no-+tag form before sending to the API
 * so the stored value matches regardless of how the user typed it.
 *
 * Only Gmail / Googlemail local-part dots are removed. Domain dots (.com, .io, ...)
 * and dots for non-Gmail providers (where dots are significant) are left intact.
 */
const GMAIL_DOMAINS = new Set(["gmail.com", "googlemail.com"]);

export function normalizeEmail(raw) {
  if (raw == null) return raw;
  let email = String(raw).trim().toLowerCase();
  if (!email) return email;

  const at = email.lastIndexOf("@");
  if (at <= 0) return email;

  let local = email.slice(0, at);
  const domain = email.slice(at + 1);

  if (GMAIL_DOMAINS.has(domain)) {
    const plus = local.indexOf("+");
    if (plus !== -1) local = local.slice(0, plus);
    local = local.replace(/\./g, "");
  }

  return `${local}@${domain}`;
}

export default normalizeEmail;
