-- Customer signature captured on the Service Job Card at job creation (PNG data URL)
ALTER TABLE public.jobs ADD COLUMN IF NOT EXISTS customer_signature TEXT;

COMMENT ON COLUMN public.jobs.customer_signature IS 'Customer signature PNG data URL from Service Job Card (set at job creation / signing).';
