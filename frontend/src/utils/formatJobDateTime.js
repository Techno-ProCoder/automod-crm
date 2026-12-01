/**
 * Parse job timestamps (created_at, etc.) for consistent list UI.
 * @param {string|number|Date|null|undefined} value
 * @returns {{ dateLine: string, timeLine: string, fullTitle: string } | null}
 */
export function formatJobDateTimeParts(value) {
  if (value == null || value === "") return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  const dateLine = d.toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  const timeLine = d.toLocaleTimeString("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
  const fullTitle = d.toLocaleString("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
  });
  return { dateLine, timeLine, fullTitle };
}

/** Raw ISO or created_at-style field from API rows */
export function getJobTimestamp(job) {
  if (!job || typeof job !== "object") return null;
  return (
    job.created_at ||
    job.createdAt ||
    job.created ||
    null
  );
}
