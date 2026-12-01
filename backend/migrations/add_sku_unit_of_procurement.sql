-- Migration: Add unit_of_procurement to skus table
-- Safe to run multiple times (idempotent).

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'skus' AND column_name = 'unit_of_procurement'
  ) THEN
    ALTER TABLE public.skus ADD COLUMN unit_of_procurement VARCHAR(30) DEFAULT 'pieces';
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'skus_unit_of_procurement_check'
  ) THEN
    ALTER TABLE public.skus ADD CONSTRAINT skus_unit_of_procurement_check
      CHECK (unit_of_procurement IN (
        'pieces', 'litre', 'kilogram', 'gram', 'feet', 'meter',
        'centimeter', 'milliliter', 'box', 'pack', 'set',
        'pair', 'dozen', 'roll', 'sheet', 'bundle', 'other'
      ));
  END IF;
END $$;

COMMENT ON COLUMN public.skus.unit_of_procurement IS 'Unit of procurement for this SKU (pieces, litre, kg, etc.)';
