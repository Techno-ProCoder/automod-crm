-- Add discount_percent to skus for per-SKU discount (defined by Tier 6 warehouse manager)
-- Discount is applied when calculating internal order pricing and billing.

ALTER TABLE public.skus
  ADD COLUMN IF NOT EXISTS discount_percent numeric DEFAULT 0;

COMMENT ON COLUMN public.skus.discount_percent IS 'Discount percentage (0-100) applied for internal orders; defined by Tier 6.';

-- Optional: add discount_amount to order_receipts for storing total discount on bill
ALTER TABLE public.order_receipts
  ADD COLUMN IF NOT EXISTS discount_amount numeric DEFAULT 0;

COMMENT ON COLUMN public.order_receipts.discount_amount IS 'Total discount amount applied (from per-SKU discounts) for this receipt.';
