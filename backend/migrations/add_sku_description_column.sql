-- Migration: Add description column to skus table
-- Run this in Supabase SQL Editor. Safe to run multiple times (idempotent).

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'skus' AND column_name = 'description'
  ) THEN
    ALTER TABLE public.skus ADD COLUMN description TEXT;
    COMMENT ON COLUMN public.skus.description IS 'Optional product description for the SKU';
  END IF;
END $$;
