/**
 * Canonical email normalization for LOGIN identity (users + staff).
 *
 * Gmail ignores dots in the local part and treats everything after a "+" as a
 * subaddress, so "j.a.y@gmail.com", "jay@gmail.com" and "jay+x@gmail.com" are all
 * the SAME account. We store the canonical (dotless, no +tag) form so lookups and
 * logins are consistent regardless of how the user types their address.
 *
 * Only Gmail / Googlemail dots are stripped. Dots in the DOMAIN (.com, .io, ...)
 * and dots for non-Gmail providers (where dots ARE significant) are left intact.
 */
const GMAIL_DOMAINS = new Set(["gmail.com", "googlemail.com"]);

function normalizeEmail(raw) {
  if (raw == null) return raw;
  let email = String(raw).trim().toLowerCase();
  if (!email) return email;

  const at = email.lastIndexOf("@");
  if (at <= 0) return email; // not a normal address; just trimmed+lowercased

  let local = email.slice(0, at);
  const domain = email.slice(at + 1);

  if (GMAIL_DOMAINS.has(domain)) {
    // Drop +subaddress
    const plus = local.indexOf("+");
    if (plus !== -1) local = local.slice(0, plus);
    // Remove all dots from the local part only (domain is untouched)
    local = local.replace(/\./g, "");
  }

  return `${local}@${domain}`;
}

module.exports = { normalizeEmail, GMAIL_DOMAINS };
