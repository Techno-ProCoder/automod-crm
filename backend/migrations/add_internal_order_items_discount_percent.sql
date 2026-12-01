-- Per-line discount on internal order items (same model as po_items / warehouse branch orders)
ALTER TABLE public.internal_order_items
  ADD COLUMN IF NOT EXISTS discount_percent numeric DEFAULT 0;

COMMENT ON COLUMN public.internal_order_items.discount_percent IS 'Discount percentage (0-100) applied on this branch order line at order time.';
