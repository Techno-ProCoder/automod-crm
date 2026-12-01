/** Normalize tier prop/path to tier1…tier5 / tier1a */
export function normalizeJobTierKey(tier) {
  if (tier == null || tier === "") return "";
  const raw = String(tier).toLowerCase().trim();
  if (raw === "tier1a" || raw === "1a") return "tier1a";
  if (raw.startsWith("tier")) return raw.replace(/\s+/g, "");
  const n = Number(tier);
  if (n === 11) return "tier1a";
  if (Number.isFinite(n) && n >= 1 && n <= 5) return `tier${n}`;
  return raw;
}

export function isTier45Key(tierKey) {
  return tierKey === "tier4" || tierKey === "tier5";
}

/** Quality of tint is editable only when creating/editing as tier 1–3 */
export function canEditQualityOfTint(tier) {
  const k = normalizeJobTierKey(tier);
  return ["tier1", "tier1a", "tier2", "tier3"].includes(k);
}

/** Tier 4–5 job views hide quality of tint */
export function canViewQualityOfTint(viewerTier) {
  const k = normalizeJobTierKey(viewerTier);
  if (!k) return true;
  return !isTier45Key(k);
}

export function readJobOptionalFields(job, { trim = true } = {}) {
  if (!job) {
    return { tint_percent: "", quality_of_tint: "", additional_notes: "" };
  }
  const normalize = (value) => {
    const text = String(value ?? "");
    return trim ? text.trim() : text;
  };
  return {
    tint_percent: normalize(job.tint_percent ?? job.tintPercent),
    quality_of_tint: normalize(job.quality_of_tint ?? job.qualityOfTint),
    additional_notes: normalize(job.additional_notes ?? job.additionalNotes),
  };
}

export function hasVisibleJobOptionalFields(job, viewerTier) {
  const f = readJobOptionalFields(job);
  const showQuality = canViewQualityOfTint(viewerTier);
  return (
    !!f.tint_percent ||
    (showQuality && !!f.quality_of_tint) ||
    !!f.additional_notes
  );
}

export function jobOptionalFieldsForApi(fields) {
  const tint = String(fields?.tint_percent ?? fields?.tintPercent ?? "").trim().slice(0, 32);
  const quality = String(fields?.quality_of_tint ?? fields?.qualityOfTint ?? "").trim().slice(0, 120);
  const notes = String(fields?.additional_notes ?? fields?.additionalNotes ?? "").trim().slice(0, 2000);
  return {
    tint_percent: tint || null,
    quality_of_tint: quality || null,
    additional_notes: notes || null,
  };
}
