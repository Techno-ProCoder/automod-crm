/** Digits only — must match DB generated column `leads.mobile_normalized`. */
function normalizePhoneDigits(phone) {
  if (phone == null) return "";
  return String(phone).replace(/\D/g, "");
}

module.exports = { normalizePhoneDigits };
