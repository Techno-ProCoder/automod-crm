-- Complete fields used by SKU CRUD, inventory, and warehouse API handlers.
ALTER TABLE public.skus
  ADD COLUMN IF NOT EXISTS description TEXT,
  ADD COLUMN IF NOT EXISTS image_file_name TEXT,
  ADD COLUMN IF NOT EXISTS min_quantity_ordered NUMERIC,
  ADD COLUMN IF NOT EXISTS consumption VARCHAR(20) NOT NULL DEFAULT 'absolute',
  ADD COLUMN IF NOT EXISTS usage_label TEXT,
  ADD COLUMN IF NOT EXISTS usage_percent NUMERIC;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.skus'::regclass
      AND conname = 'skus_consumption_check'
  ) THEN
    ALTER TABLE public.skus
      ADD CONSTRAINT skus_consumption_check
      CHECK (consumption IN ('absolute', 'partial'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_skus_company_code
  ON public.skus(company_id, code);
