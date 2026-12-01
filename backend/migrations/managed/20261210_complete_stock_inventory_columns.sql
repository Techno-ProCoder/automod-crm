-- Stock controllers select and update these location-specific thresholds.
ALTER TABLE public.stock
  ADD COLUMN IF NOT EXISTS min_stock_level NUMERIC NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS max_stock_level NUMERIC;

CREATE INDEX IF NOT EXISTS idx_stock_company_location
  ON public.stock(company_id, location_id);
CREATE INDEX IF NOT EXISTS idx_stock_low_threshold
  ON public.stock(company_id, location_id, on_hand, min_stock_level);
