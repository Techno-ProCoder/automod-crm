-- Per service line: staff marked "upsell" when suggesting add-on at job billing.
-- Run in Supabase SQL Editor. Safe to run multiple times.

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'invoice_items' AND column_name = 'is_upsell'
  ) THEN
    ALTER TABLE public.invoice_items
    ADD COLUMN is_upsell BOOLEAN NOT NULL DEFAULT FALSE;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_invoice_items_company_upsell
  ON public.invoice_items (company_id, is_upsell)
  WHERE is_upsell = TRUE;
