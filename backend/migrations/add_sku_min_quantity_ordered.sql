-- Migration: Add min_quantity_ordered column to skus table
-- Used for warehouse order approval: if any SKU in an order has requested_qty >= min_quantity_ordered, Tier 1A approval is required.
-- If all SKUs have requested_qty < min_quantity_ordered, no Tier 1A approval needed (Tier 1A still gets a notification).
-- Run this in Supabase SQL Editor. Safe to run multiple times (idempotent).

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'skus' AND column_name = 'min_quantity_ordered'
  ) THEN
    ALTER TABLE public.skus ADD COLUMN min_quantity_ordered NUMERIC DEFAULT NULL;
    COMMENT ON COLUMN public.skus.min_quantity_ordered IS 'If any order line has qty >= this value, Tier 1A approval is required. Null = no threshold.';
  END IF;
END $$;
