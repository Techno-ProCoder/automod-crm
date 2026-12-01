-- Link branch (internal) orders to purchase orders and track PO qty allocated to branches

ALTER TABLE public.po_items
  ADD COLUMN IF NOT EXISTS qty_branch_allocated NUMERIC NOT NULL DEFAULT 0;

COMMENT ON COLUMN public.po_items.qty_branch_allocated IS
  'Quantity from this PO line reserved for branch orders (subtracted from warehouse receive qty).';

ALTER TABLE public.internal_orders
  ADD COLUMN IF NOT EXISTS purchase_order_id UUID REFERENCES public.purchase_orders(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_internal_orders_purchase_order
  ON public.internal_orders(purchase_order_id);

ALTER TABLE public.internal_order_items
  ADD COLUMN IF NOT EXISTS po_item_id UUID REFERENCES public.po_items(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_internal_order_items_po_item
  ON public.internal_order_items(po_item_id);

-- PO header discount/grand total (required by Tier 6 PO create/update)
ALTER TABLE public.purchase_orders
  ADD COLUMN IF NOT EXISTS discount_amount numeric DEFAULT 0,
  ADD COLUMN IF NOT EXISTS grand_total numeric DEFAULT 0;

UPDATE public.purchase_orders
SET grand_total = COALESCE(total, 0)
WHERE grand_total IS NULL OR grand_total = 0;
