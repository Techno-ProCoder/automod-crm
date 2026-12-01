-- Persist total tax on warehouse bills (internal order receipts)
ALTER TABLE public.order_receipts
  ADD COLUMN IF NOT EXISTS tax_amount numeric DEFAULT 0;

COMMENT ON COLUMN public.order_receipts.tax_amount IS 'Total tax amount applied (from per-SKU tax rates after line discounts) for this receipt.';
