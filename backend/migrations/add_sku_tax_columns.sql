-- Migration: Add tax_type_id and tax_rate to skus table (for SKU-level taxation)
-- Run this if skus table doesn't have these columns yet
-- Note: tax_type_id references tax_rates(id) - ensure tax_rates table exists first

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_schema = 'public' AND table_name = 'skus' AND column_name = 'tax_type_id'
  ) THEN
    ALTER TABLE public.skus ADD COLUMN tax_type_id UUID;
    -- Add FK if tax_rates exists: ALTER TABLE public.skus ADD CONSTRAINT fk_skus_tax_type 
    --   FOREIGN KEY (tax_type_id) REFERENCES public.tax_rates(id);
  END IF;
  
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_schema = 'public' AND table_name = 'skus' AND column_name = 'tax_rate'
  ) THEN
    ALTER TABLE public.skus ADD COLUMN tax_rate NUMERIC(5,2) DEFAULT 0;
  END IF;
END $$;
