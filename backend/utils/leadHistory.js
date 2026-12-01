/**
 * Lead activity in `lead_history.payload` (JSONB).
 * - visibility: tier1_only — assignment audit; hidden from tier 2/3 in API.
 * - visibility: all_tiers — field edits; visible to tier 1, 2, 3.
 */
const VISIBILITY_TIER1_ONLY = "tier1_only";
const VISIBILITY_ALL_TIERS = "all_tiers";

function isTier1Viewer(tierLevel) {
  return tierLevel === 1 || tierLevel === 11;
}

/** Strip tier-1-only rows for tier 2/3. */
function filterLeadHistoryForTier(items, tierLevel) {
  if (!Array.isArray(items)) return [];
  if (isTier1Viewer(tierLevel)) return items;
  return items.filter((row) => {
    const p = row.payload;
    if (p && typeof p === "object" && p.visibility === VISIBILITY_TIER1_ONLY) return false;
    return true;
  });
}

function buildHistoryDisplayText(row) {
  const p = row.payload && typeof row.payload === "object" ? row.payload : null;
  if (row.action === "assignment" && p?.assigner_name && p?.assignee_name != null) {
    const prev =
      p.previous_assignee_name != null
        ? ` (reassigned; was: ${p.previous_assignee_name})`
        : "";
    return `${p.assigner_name} (Tier ${p.assigner_tier}) assigned this lead to ${p.assignee_name} (Tier ${p.assignee_tier})${prev}`;
  }
  if (row.action === "fields_updated" && p?.actor_name) {
    const fields = Array.isArray(p.changed_fields) && p.changed_fields.length
      ? p.changed_fields.join(", ")
      : "contact fields";
    return `${p.actor_name} (Tier ${p.actor_tier}) edited: ${fields}`;
  }
  if (row.action === "auto_converted" && p?.job_id != null) {
    const amt = p.invoice_total != null ? ` (invoice total: ${p.invoice_total})` : "";
    return `Lead auto-converted from job billing — job #${p.job_id}${amt}`;
  }
  return row.comment || row.action || "—";
}

function decorateHistoryRows(rows, tierLevel) {
  const filtered = filterLeadHistoryForTier(rows, tierLevel);
  return filtered.map((row) => ({
    ...row,
    display_text: buildHistoryDisplayText(row),
  }));
}

/** Collect human-readable field names that actually changed. */
function collectChangedFieldLabels(before, after, allowedKeys) {
  const labels = [];
  const keyLabels = {
    mobile: "Phone",
    email: "Email",
    location_id: "Location",
    campaign_name: "Campaign",
    ad_name: "Ads",
    lead_channel: "Channel",
    heat: "Heat (Hot/Cold/Warm)",
    qualification_flag: "Qualification",
    is_crm_active: "CRM active",
  };
  for (const key of allowedKeys) {
    if (after[key] === undefined) continue;
    const prev = before[key] ?? null;
    const next = after[key] ?? null;
    if (String(prev ?? "") !== String(next ?? "")) {
      labels.push(keyLabels[key] || key);
    }
  }
  return labels;
}

module.exports = {
  VISIBILITY_TIER1_ONLY,
  VISIBILITY_ALL_TIERS,
  isTier1Viewer,
  filterLeadHistoryForTier,
  buildHistoryDisplayText,
  decorateHistoryRows,
  collectChangedFieldLabels,
};
