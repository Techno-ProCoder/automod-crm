/** CRM staff chat: WhatsApp-style day labels + bubble times (theme orange). */

export const CRM_CHAT_PANEL_BG =
  "linear-gradient(180deg, #FFF9F4 0%, #FFF3E8 42%, #FFEDD5 100%)";

/**
 * @param {object} m message row
 * @param {(m: object) => unknown} [getCreatedAtRaw]
 */
export function parseMessageDate(m, getCreatedAtRaw) {
  const raw = getCreatedAtRaw
    ? getCreatedAtRaw(m)
    : m.createdAt ?? m.created_at ?? m.sent_at ?? null;
  if (raw == null || raw === "") return null;
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function formatDayLabel(date) {
  if (!date || Number.isNaN(date.getTime())) return "";
  const d0 = new Date(date);
  d0.setHours(0, 0, 0, 0);
  const n0 = new Date();
  n0.setHours(0, 0, 0, 0);
  const diffDays = Math.round((n0 - d0) / 86400000);
  if (diffDays === 0) return "Today";
  if (diffDays === 1) return "Yesterday";
  const yNow = n0.getFullYear();
  const yD = d0.getFullYear();
  if (yD === yNow) {
    return d0.toLocaleDateString(undefined, {
      weekday: "long",
      month: "short",
      day: "numeric",
    });
  }
  return d0.toLocaleDateString(undefined, {
    weekday: "long",
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function formatBubbleTime(date) {
  if (!date || Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
  });
}

export function resolveMessageReadStatus(m) {
  return !!(m?.isRead ?? m?.is_read ?? m?.read_status);
}

/**
 * @param {object[]} messages
 * @param {{ isMine?: (m: object) => boolean, getText?: (m: object) => string, getCreatedAtRaw?: (m: object) => unknown, getReadStatus?: (m: object) => boolean }} [opts]
 */
export function buildChatTimeline(messages, opts = {}) {
  const isMineFn = opts.isMine ?? ((m) => m.from === "me");
  const getTextFn =
    opts.getText ??
    ((m) => m.text ?? m.content ?? m.message_text ?? "");
  const getRawFn =
    opts.getCreatedAtRaw ??
    ((m) => m.createdAt ?? m.created_at ?? m.sent_at ?? null);
  const getSenderLabelFn = opts.getSenderLabel ?? (() => null);
  const getReadStatusFn =
    opts.getReadStatus ?? ((m) => resolveMessageReadStatus(m));

  const rows = [];
  let prevDayKey = null;

  (messages || []).forEach((m, i) => {
    const text = getTextFn(m);
    const mine = isMineFn(m);
    const at = parseMessageDate(m, getRawFn);
    const senderLabel = !mine ? getSenderLabelFn(m) : null;

    if (at) {
      const dayKey = `${at.getFullYear()}-${at.getMonth()}-${at.getDate()}`;
      if (dayKey !== prevDayKey) {
        prevDayKey = dayKey;
        rows.push({
          type: "day",
          key: `day-${dayKey}-${i}`,
          label: formatDayLabel(at),
        });
      }
    }

    rows.push({
      type: "msg",
      key: m.id != null ? `msg-${m.id}` : `msg-idx-${i}`,
      text,
      isMine: mine,
      isRead: mine ? getReadStatusFn(m) : false,
      at,
      senderLabel: senderLabel || null,
    });
  });

  return rows;
}
