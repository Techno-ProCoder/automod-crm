-- Migration: Add consumption column to invoice_items
-- Stores consumption type (absolute/partial) for SKU items - used for stock deduction on job completion.
-- Run in Supabase SQL Editor. Safe to run multiple times (idempotent).

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'invoice_items' AND column_name = 'consumption'
  ) THEN
    ALTER TABLE public.invoice_items 
    ADD COLUMN consumption VARCHAR(20) DEFAULT 'absolute' 
    CHECK (consumption IN ('absolute', 'partial'));
  END IF;
END $$;
