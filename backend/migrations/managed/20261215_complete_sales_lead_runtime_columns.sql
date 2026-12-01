ALTER TABLE public.leads
  ADD COLUMN IF NOT EXISTS qualification_flag VARCHAR(32),
  ADD COLUMN IF NOT EXISTS is_crm_active BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS crm_lead_type VARCHAR(32),
  ADD COLUMN IF NOT EXISTS lead_event_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS campaign_name TEXT,
  ADD COLUMN IF NOT EXISTS ad_name TEXT,
  ADD COLUMN IF NOT EXISTS conversion_invoice_total NUMERIC(12, 2),
  ADD COLUMN IF NOT EXISTS converted_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS converted_job_id INTEGER REFERENCES public.jobs(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS lead_channel VARCHAR(40);

CREATE INDEX IF NOT EXISTS idx_leads_company_crm_active
  ON public.leads(company_id, is_crm_active, created_at DESC);
