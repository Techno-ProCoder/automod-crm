const { insert } = require("./pg");

/**
 * Insert followups row; if DB lacks meeting_link / reminder_* columns,
 * retry with base columns only and fold meet link into message.
 */
async function supabaseFollowupsInsert(payload) {
  let { data, error } = await insert("followups", payload);
  if (!error) return { data, error };

  const msg = String(error.message || "");
  const schemaMismatch =
    error.code === "42703" ||
    msg.includes("reminder_at") ||
    msg.includes("meeting_link") ||
    msg.includes("reminder_notified_at");

  if (!schemaMismatch) return { data, error };

  const hadOptionalKeys =
    Object.prototype.hasOwnProperty.call(payload, "meeting_link") ||
    Object.prototype.hasOwnProperty.call(payload, "reminder_at") ||
    Object.prototype.hasOwnProperty.call(payload, "reminder_notified_at");

  if (!hadOptionalKeys) return { data, error };

  console.warn(
    "followups insert: optional columns missing in DB schema; retrying without meeting_link/reminder fields"
  );

  const meeting_link = payload.meeting_link;
  const { meeting_link: _ml, reminder_at: _ra, reminder_notified_at: _rn, ...rest } = payload;
  let message = rest.message;
  if (meeting_link != null && String(meeting_link).trim()) {
    const extra = `Meet link: ${String(meeting_link).trim()}`;
    message = message ? `${message}\n${extra}` : extra;
  }

  ({ data, error } = await insert("followups", { ...rest, message }));
  return { data, error };
}

module.exports = { followupsInsert: supabaseFollowupsInsert, supabaseFollowupsInsert };
