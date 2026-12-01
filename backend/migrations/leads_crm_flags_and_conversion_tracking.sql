-- =============================================================================
-- Leads: CRM flags (qualification, active/inactive) + conversion tracking
-- =============================================================================
-- Context:
--   - `heat` (cold/warm/hot) already exists on public.leads — use for Hot/Cold/Warm.
--   - `status` includes pipeline values including `qualified` and `converted`.
--     This migration adds *separate* sales-qualification and CRM-active flags so
--     users can mark "qualified/not qualified" and "active/inactive" without
--     forcing a full pipeline status change.
--   - Auto-conversion: when job billing is created, match customer phone to an
--     active lead and set status to `converted`, plus store job + invoice total.
-- =============================================================================

-- Optional: normalize phone for matching (digits only). Application should mirror
-- the same normalization when comparing job customer_mobile to leads.
ALTER TABLE public.leads
  ADD COLUMN IF NOT EXISTS mobile_normalized text
  GENERATED ALWAYS AS (
    NULLIF(regexp_replace(COALESCE(mobile, ''), '[^0-9]', '', 'g'), '')
  ) STORED;

-- Sales qualification flag (editable by tier 1/2/3 on allotted leads)
-- Distinct from lead_status = 'qualified' (pipeline stage).
ALTER TABLE public.leads
  ADD COLUMN IF NOT EXISTS qualification_flag text NOT NULL DEFAULT 'unset'
    CHECK (qualification_flag IN ('unset', 'qualified', 'not_qualified'));

-- CRM list visibility / follow-up active marker (editable)
ALTER TABLE public.leads
  ADD COLUMN IF NOT EXISTS is_crm_active boolean NOT NULL DEFAULT true;

-- Set when a lead is auto-marked converted via job billing (phone match)
ALTER TABLE public.leads
  ADD COLUMN IF NOT EXISTS converted_job_id integer REFERENCES public.jobs(id) ON DELETE SET NULL;

ALTER TABLE public.leads
  ADD COLUMN IF NOT EXISTS converted_at timestamptz;

-- Snapshot of invoice total at conversion time (from invoices.total when billing runs)
ALTER TABLE public.leads
  ADD COLUMN IF NOT EXISTS conversion_invoice_total numeric(14, 2);

COMMENT ON COLUMN public.leads.qualification_flag IS 'Sales qualification: unset | qualified | not_qualified (user-editable)';
COMMENT ON COLUMN public.leads.is_crm_active IS 'Active/inactive in CRM lists (user-editable); auto-conversion only considers active leads';
COMMENT ON COLUMN public.leads.converted_job_id IS 'Job that triggered auto-conversion (phone match + billing)';
COMMENT ON COLUMN public.leads.conversion_invoice_total IS 'Invoice total recorded when lead was auto-converted';
COMMENT ON COLUMN public.leads.mobile_normalized IS 'Digits-only mobile for matching against job/customer phone';

CREATE INDEX IF NOT EXISTS idx_leads_company_mobile_normalized
  ON public.leads (company_id, mobile_normalized)
  WHERE mobile_normalized IS NOT NULL AND mobile_normalized <> '';

CREATE INDEX IF NOT EXISTS idx_leads_assigned_conversion
  ON public.leads (company_id, assigned_to, status)
  WHERE assigned_to IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_leads_company_crm_active
  ON public.leads (company_id, is_crm_active);

-- =============================================================================
-- After deploy: backfill mobile_normalized for existing rows (generated column
-- backfills on add in PostgreSQL 12+). Verify with:
--   SELECT id, mobile, mobile_normalized FROM leads LIMIT 5;
-- =============================================================================
