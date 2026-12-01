/** Format ISO timestamp for <input type="datetime-local" /> in local timezone */
export function requestedDeliveryToDatetimeLocal(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Parse datetime-local value to ISO string for API */
export function requestedDeliveryFromDatetimeLocal(localValue) {
  const v = String(localValue || "").trim();
  if (!v) return null;
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString();
}

export function readRequestedDeliveryAt(job) {
  const raw = job?.requested_delivery_at ?? job?.requestedDeliveryAt;
  if (!raw) return "";
  return String(raw);
}

export function hasRequestedDelivery(job) {
  return !!readRequestedDeliveryAt(job);
}

export function formatRequestedDeliveryDisplay(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

export function requestedDeliveryForApi(fields) {
  const iso = requestedDeliveryFromDatetimeLocal(
    fields?.requested_delivery_local ?? fields?.requestedDeliveryLocal
  );
  if (iso) return { requested_delivery_at: iso };
  const direct = fields?.requested_delivery_at ?? fields?.requestedDeliveryAt;
  if (direct) {
    const d = new Date(direct);
    if (!Number.isNaN(d.getTime())) return { requested_delivery_at: d.toISOString() };
  }
  return { requested_delivery_at: null };
}
