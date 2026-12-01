const { query, update, remove } = require("./pg");

/**
 * Remove a partially-created job and related rows after a failed create-with-billing flow.
 */
async function rollbackJobCreation(_db, {
  companyId,
  jobId,
  usedCustomerOffers = [],
  grantedCustomerOfferIds = [],
}) {
  if (!companyId || jobId == null) return;

  for (const used of usedCustomerOffers) {
    if (!used?.customerOfferId) continue;
    const remaining = Number.isFinite(used.previousRemaining)
      ? used.previousRemaining
      : (used.previousRemaining ?? 0) + 1;
    await update(
      "customer_offers",
      { remaining, updated_at: new Date().toISOString() },
      "id = $1 AND company_id = $2",
      [used.customerOfferId, companyId]
    );
  }

  await remove("job_offer_redemptions", "job_id = $1 AND company_id = $2", [jobId, companyId]);
  await remove("job_offer_rewards", "job_id = $1 AND company_id = $2", [jobId, companyId]);

  if (grantedCustomerOfferIds.length > 0) {
    const ph = grantedCustomerOfferIds.map((_, i) => `$${i + 2}`).join(", ");
    await remove(
      "customer_offers",
      `id IN (${ph}) AND company_id = $1`,
      [companyId, ...grantedCustomerOfferIds]
    );
  }

  await remove("customer_offers", "earned_from_job_id = $1 AND company_id = $2", [jobId, companyId]);

  const { data: invoices } = await query(
    `SELECT id FROM invoices WHERE job_id = $1 AND company_id = $2`,
    [jobId, companyId]
  );

  const invoiceIds = (invoices || []).map((row) => row.id);
  if (invoiceIds.length > 0) {
    const ph = invoiceIds.map((_, i) => `$${i + 1}`).join(", ");
    await remove("payments", `invoice_id IN (${ph})`, invoiceIds);
    await remove("invoice_items", `invoice_id IN (${ph})`, invoiceIds);
    await remove("invoices", `id IN (${ph}) AND company_id = $${invoiceIds.length + 1}`, [
      ...invoiceIds,
      companyId,
    ]);
  }

  const { data: stepAssignments } = await query(
    `SELECT id FROM job_step_assignments WHERE job_id = $1`,
    [jobId]
  );

  const stepAssignmentIds = (stepAssignments || []).map((row) => row.id);
  if (stepAssignmentIds.length > 0) {
    const ph = stepAssignmentIds.map((_, i) => `$${i + 1}`).join(", ");
    await remove("job_step_group_assignments", `job_step_assignment_id IN (${ph})`, stepAssignmentIds);
  }

  await remove("job_step_assignments", "job_id = $1", [jobId]);
  await remove("job_staff_assignments", "job_id = $1", [jobId]);
  await remove("jobs", "id = $1 AND company_id = $2", [jobId, companyId]);
}

module.exports = { rollbackJobCreation };
