-- Stores staff explanation when initial job billing uses a price below catalog base rate (shown on job + Tier 1/2 notifications).
ALTER TABLE public.jobs ADD COLUMN IF NOT EXISTS below_base_price_reason TEXT;

COMMENT ON COLUMN public.jobs.below_base_price_reason IS
  'Reason entered at billing when one or more service line prices are below base rate';
