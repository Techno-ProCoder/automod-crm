/** Known workflow status codes → display labels (warehouse / internal orders / POs). */
const STATUS_LABELS = {
  draft: "Draft",
  submitted: "Submitted",
  pending_tier1: "Pending Tier1",
  pending_tier1a: "Pending Tier1A",
  pending_tier2: "Pending Tier2",
  approved_tier1: "Approved Tier1",
  approved_tier1a: "Approved Tier1A",
  approved: "Approved",
  rejected: "Rejected",
  processing: "Processing",
  packed: "Packed",
  shipped: "Shipped",
  delivered: "Delivered",
  received: "Received",
  completed: "Completed",
  cancelled: "Cancelled",
  canceled: "Canceled",
  ordered: "Ordered",
  partial: "Partial",
  partially_received: "Partially Received",
  requested: "Requested",
  finalized: "Finalized",
  in_transit: "In Transit",
};

function formatStatusToken(token) {
  if (!token) return "";
  const tierMatch = String(token).match(/^tier(\d+)(a)?$/i);
  if (tierMatch) {
    return `Tier${tierMatch[1]}${tierMatch[2] ? "A" : ""}`;
  }
  const lower = String(token).toLowerCase();
  return lower.charAt(0).toUpperCase() + lower.slice(1);
}

/**
 * Human-readable label for snake_case workflow statuses.
 * e.g. pending_tier1a → "Pending Tier1A", processing → "Processing"
 */
export function formatStatusLabel(status) {
  if (status == null || status === "") return "—";
  const key = String(status).trim().toLowerCase();
  if (STATUS_LABELS[key]) return STATUS_LABELS[key];

  const parts = key.split("_").filter(Boolean);
  if (parts.length === 0) return "—";
  return parts.map(formatStatusToken).join(" ");
}
