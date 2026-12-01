-- Per-line discount on purchase order items (same model as warehouse/internal orders)
ALTER TABLE public.po_items
  ADD COLUMN IF NOT EXISTS discount_percent numeric DEFAULT 0;

COMMENT ON COLUMN public.po_items.discount_percent IS 'Discount percentage (0-100) applied on this PO line at order time.';
