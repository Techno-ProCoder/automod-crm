export function normalizeAttendanceLogs(logs) {
  if (!logs) return {};
  if (typeof logs === "string") {
    try {
      return JSON.parse(logs);
    } catch {
      return {};
    }
  }
  return typeof logs === "object" ? logs : {};
}

export function getAttendanceAuditEntries(record) {
  if (!record) return [];
  const logs = normalizeAttendanceLogs(record.logs);
  const history = Array.isArray(logs.action_history) ? [...logs.action_history] : [];

  if (history.length > 0) {
    return history.sort((a, b) => new Date(a.at || 0) - new Date(b.at || 0));
  }

  const legacy = [];
  if (record.confirmation_status === "approved") {
    legacy.push({
      action: "approved",
      by_name: record.approver_name || "—",
      at: record.updated_at,
      notes: logs.approval_notes || "",
    });
  }
  if (record.confirmation_status === "rejected") {
    legacy.push({
      action: "rejected",
      by_name: record.approver_name || "—",
      at: record.updated_at,
      notes: record.edit_reason || logs.rejection_notes || "",
    });
  }
  return legacy;
}

export function formatAuditActionLabel(action) {
  switch (action) {
    case "approved":
      return "Approved";
    case "rejected":
      return "Rejected";
    case "edited":
      return "Edited";
    case "marked":
      return "Marked";
    default:
      return action || "Action";
  }
}

const CHANGE_FIELD_GROUPS = [
  { label: "Check-in time", keys: ["local_in_time", "check_in_time"], type: "time" },
  { label: "Check-out time", keys: ["local_out_time", "check_out_time"], type: "time" },
  { label: "Status", keys: ["status"], type: "status" },
  { label: "Notes", keys: ["notes"], type: "text" },
];

function isIsoDateTime(value) {
  return typeof value === "string" && /\d{4}-\d{2}-\d{2}T/.test(value);
}

function formatStatusValue(value) {
  if (value == null || value === "") return "—";
  return String(value)
    .replace(/_/g, " ")
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

function formatTimeValue(value) {
  if (value == null || value === "") return "—";

  const text = String(value).trim();
  if (!text) return "—";

  if (isIsoDateTime(text)) {
    const date = new Date(text);
    if (!Number.isNaN(date.getTime())) {
      return date.toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      });
    }
  }

  return text;
}

function formatChangeValue(value, type) {
  if (type === "status") return formatStatusValue(value);
  if (type === "time") return formatTimeValue(value);
  if (value == null || value === "") return "—";
  return String(value);
}

function pickChangeEntry(changes, keys) {
  for (const key of keys) {
    const val = changes?.[key];
    if (val && typeof val === "object" && ("from" in val || "to" in val)) {
      return val;
    }
  }
  return null;
}

export function getAuditChangeItems(changes) {
  if (!changes || typeof changes !== "object") return [];

  return CHANGE_FIELD_GROUPS.map(({ label, keys, type }) => {
    const entry = pickChangeEntry(changes, keys);
    if (!entry) return null;

    const from = formatChangeValue(entry.from, type);
    const to = formatChangeValue(entry.to, type);
    if (from === to) return null;

    return { label, from, to };
  }).filter(Boolean);
}

export function formatAuditChanges(changes) {
  const items = getAuditChangeItems(changes);
  if (!items.length) return null;
  return items.map(({ label, from, to }) => `${label}: ${from} → ${to}`).join("; ");
}

export function formatAuditTimestamp(value) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString([], {
    day: "numeric",
    month: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}
