const { normalizePhoneDigits } = require("./phoneNormalize");
const { VISIBILITY_ALL_TIERS } = require("./leadHistory");
const { query, queryOne, update, insert } = require("./pg");

const CONVERTIBLE_STATUSES = ["new", "contacted", "in_progress", "qualified"];

const LEAD_MATCH_SQL = `
  SELECT
    l.id,
    l.status,
    l.assigned_to,
    l.converted_job_id,
    l.name,
    l.mobile,
    l.is_crm_active,
    json_build_object(
      'id', u.id,
      'name', u.name,
      'email', u.email
    ) AS assigned_user
  FROM leads l
  LEFT JOIN users u ON u.id = l.assigned_to
`;

/** Try +91xxxxxxxxxx vs 10-digit local, etc. */
function normalizedPhoneVariants(phoneRaw) {
  const digits = normalizePhoneDigits(phoneRaw);
  if (!digits || digits.length < 8) return [];
  const variants = new Set([digits]);
  if (digits.length >= 10) variants.add(digits.slice(-10));
  if (digits.length === 10) variants.add(`91${digits}`);
  if (digits.startsWith("91") && digits.length === 12) variants.add(digits.slice(2));
  return [...variants].filter((v) => v && v.length >= 8);
}

async function fetchLeadByNormalized(_db, companyId, mobileNorm) {
  const { data, error } = await queryOne(
    `${LEAD_MATCH_SQL}
     WHERE l.company_id = $1
       AND l.is_crm_active = true
       AND l.status::text = ANY($2::text[])
       AND l.mobile_normalized = $3
     ORDER BY l.created_at DESC
     LIMIT 1`,
    [companyId, CONVERTIBLE_STATUSES, mobileNorm]
  );

  if (error) {
    console.error("fetchLeadByNormalized:", error.message);
    return null;
  }
  return data || null;
}

/**
 * Find one active CRM lead for phone match (billing / UI).
 * Requires migration: mobile_normalized, is_crm_active on public.leads.
 */
async function findActiveLeadForPhoneMatch(_db, companyId, phoneRaw) {
  const tries = normalizedPhoneVariants(phoneRaw);
  for (const norm of tries) {
    const row = await fetchLeadByNormalized(null, companyId, norm);
    if (row) return row;
  }
  return null;
}

/**
 * After invoice is created: mark matching lead converted and store revenue snapshot.
 */
async function applyLeadConversionAfterBilling(opts) {
  const {
    companyId,
    actorUserId,
    jobId,
    invoiceId,
    invoiceTotal,
    customerPhone,
  } = opts;

  const lead = await findActiveLeadForPhoneMatch(null, companyId, customerPhone);
  if (!lead) return { converted: false };

  if (lead.converted_job_id != null && Number(lead.converted_job_id) !== Number(jobId)) {
    return { converted: false, reason: "lead_already_linked_to_other_job" };
  }

  const now = new Date().toISOString();
  const totalNum =
    invoiceTotal != null && invoiceTotal !== ""
      ? Number(invoiceTotal)
      : null;

  const { error: upErr } = await update(
    "leads",
    {
      status: "converted",
      converted_job_id: jobId,
      converted_at: now,
      conversion_invoice_total: totalNum,
      updated_at: now,
      last_interaction_at: now,
    },
    "id = $1 AND company_id = $2",
    [lead.id, companyId]
  );

  if (upErr) {
    console.error("applyLeadConversionAfterBilling update:", upErr);
    return { converted: false, error: upErr.message };
  }

  await insert("lead_history", {
    lead_id: lead.id,
    user_id: actorUserId || null,
    action: "auto_converted",
    comment: `Lead auto-converted when job billing was created (invoice #${invoiceId})`,
    payload: {
      visibility: VISIBILITY_ALL_TIERS,
      job_id: jobId,
      invoice_id: invoiceId,
      invoice_total: totalNum,
    },
    created_at: now,
  });

  return { converted: true, lead_id: lead.id };
}

module.exports = {
  findActiveLeadForPhoneMatch,
  applyLeadConversionAfterBilling,
  CONVERTIBLE_STATUSES,
};
