-- Immutable record of offers rewarded from a specific job (quantity granted — not wallet remaining).
CREATE TABLE IF NOT EXISTS public.job_offer_rewards (
  id BIGSERIAL PRIMARY KEY,
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  job_id INTEGER NOT NULL REFERENCES public.jobs(id) ON DELETE CASCADE,
  customer_offer_id UUID REFERENCES public.customer_offers(id) ON DELETE SET NULL,
  offer_id UUID,
  offer_name TEXT NOT NULL,
  quantity INTEGER NOT NULL DEFAULT 1 CHECK (quantity >= 1),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_job_offer_rewards_company_job
  ON public.job_offer_rewards(company_id, job_id);

COMMENT ON TABLE public.job_offer_rewards IS 'Offers granted to the customer and tied to this job (rewarded count, not remaining balance)';
