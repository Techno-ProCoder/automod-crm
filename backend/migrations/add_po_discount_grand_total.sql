-- PO header totals used by Tier 6 warehouse purchase orders (line discounts)

ALTER TABLE public.purchase_orders
  ADD COLUMN IF NOT EXISTS discount_amount numeric DEFAULT 0,
  ADD COLUMN IF NOT EXISTS grand_total numeric DEFAULT 0;

COMMENT ON COLUMN public.purchase_orders.discount_amount IS 'Sum of line-level discounts on this PO.';
COMMENT ON COLUMN public.purchase_orders.grand_total IS 'Subtotal minus discounts plus tax (and charges when applicable).';

-- Backfill from existing total where grand_total was never set
UPDATE public.purchase_orders
SET grand_total = COALESCE(total, 0)
WHERE grand_total IS NULL OR grand_total = 0;
