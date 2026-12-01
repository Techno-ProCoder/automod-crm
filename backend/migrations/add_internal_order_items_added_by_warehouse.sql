-- Lines added by Tier 6 warehouse staff after order creation (vs original branch request).
ALTER TABLE public.internal_order_items
  ADD COLUMN IF NOT EXISTS added_by_warehouse boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN public.internal_order_items.added_by_warehouse IS
  'True when the fulfilling warehouse added this line after the order was created.';
