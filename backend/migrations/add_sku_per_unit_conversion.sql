-- Migration: Per-unit volume/weight/length on SKUs and order line items
-- Safe to run multiple times (idempotent).

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'skus' AND column_name = 'volume_per_unit'
  ) THEN
    ALTER TABLE public.skus ADD COLUMN volume_per_unit NUMERIC;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'skus' AND column_name = 'weight_per_unit'
  ) THEN
    ALTER TABLE public.skus ADD COLUMN weight_per_unit NUMERIC;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'skus' AND column_name = 'length_per_unit'
  ) THEN
    ALTER TABLE public.skus ADD COLUMN length_per_unit NUMERIC;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'skus' AND column_name = 'per_unit_uom'
  ) THEN
    ALTER TABLE public.skus ADD COLUMN per_unit_uom VARCHAR(30);
  END IF;
END $$;

COMMENT ON COLUMN public.skus.volume_per_unit IS 'Volume per single unit (e.g. 0.5 litres per piece)';
COMMENT ON COLUMN public.skus.weight_per_unit IS 'Weight per single unit (e.g. 2.5 kg per piece)';
COMMENT ON COLUMN public.skus.length_per_unit IS 'Length per single unit (e.g. 3 feet per piece)';
COMMENT ON COLUMN public.skus.per_unit_uom IS 'UoM for the per-unit measurement (litre, kg, feet, etc.)';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'po_items' AND column_name = 'per_unit_conversion'
  ) THEN
    ALTER TABLE public.po_items ADD COLUMN per_unit_conversion NUMERIC;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'po_items' AND column_name = 'per_unit_conversion_uom'
  ) THEN
    ALTER TABLE public.po_items ADD COLUMN per_unit_conversion_uom VARCHAR(30);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'internal_order_items' AND column_name = 'per_unit_conversion'
  ) THEN
    ALTER TABLE public.internal_order_items ADD COLUMN per_unit_conversion NUMERIC;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'internal_order_items' AND column_name = 'per_unit_conversion_uom'
  ) THEN
    ALTER TABLE public.internal_order_items ADD COLUMN per_unit_conversion_uom VARCHAR(30);
  END IF;
END $$;

COMMENT ON COLUMN public.po_items.per_unit_conversion IS 'Last volume/weight/length per unit qty used when PO was processed';
COMMENT ON COLUMN public.po_items.per_unit_conversion_uom IS 'UoM for per_unit_conversion on PO line';
COMMENT ON COLUMN public.internal_order_items.per_unit_conversion IS 'Last volume/weight/length per unit qty used when branch order was processed';
COMMENT ON COLUMN public.internal_order_items.per_unit_conversion_uom IS 'UoM for per_unit_conversion on internal order line';
