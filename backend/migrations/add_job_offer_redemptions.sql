-- Log each time a customer offer is consumed on a job (reliable "used on job" in UI even if invoice lines differ).
CREATE TABLE IF NOT EXISTS public.job_offer_redemptions (
  id BIGSERIAL PRIMARY KEY,
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  job_id INTEGER NOT NULL REFERENCES public.jobs(id) ON DELETE CASCADE,
  customer_offer_id UUID REFERENCES public.customer_offers(id) ON DELETE SET NULL,
  offer_name TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_job_offer_redemptions_company_job
  ON public.job_offer_redemptions(company_id, job_id);

COMMENT ON TABLE public.job_offer_redemptions IS 'One row per offer use tied to a job (wallet decrement + optional invoice line)';
