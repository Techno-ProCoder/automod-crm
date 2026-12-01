-- Migration: Add consumption column to skus table
-- Values: 'absolute' (deduct from inventory when used in job) | 'partial' (no deduction)
-- Run this in Supabase SQL Editor. Safe to run multiple times (idempotent).

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'skus' AND column_name = 'consumption'
  ) THEN
    ALTER TABLE public.skus ADD COLUMN consumption VARCHAR(20) DEFAULT 'absolute';
    ALTER TABLE public.skus ADD CONSTRAINT skus_consumption_check
      CHECK (consumption IN ('absolute', 'partial'));
    COMMENT ON COLUMN public.skus.consumption IS 'absolute = deduct from stock when used in job; partial = no deduction';
  END IF;
END $$;
