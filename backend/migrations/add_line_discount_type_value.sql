-- Per-line discount mode: percent (default) or flat amount (jobs billing style)
ALTER TABLE public.po_items
  ADD COLUMN IF NOT EXISTS discount_type varchar(20) DEFAULT 'percent',
  ADD COLUMN IF NOT EXISTS discount_value numeric DEFAULT 0;

ALTER TABLE public.internal_order_items
  ADD COLUMN IF NOT EXISTS discount_type varchar(20) DEFAULT 'percent',
  ADD COLUMN IF NOT EXISTS discount_value numeric DEFAULT 0;

COMMENT ON COLUMN public.po_items.discount_type IS 'Line discount mode: percent or flat.';
COMMENT ON COLUMN public.po_items.discount_value IS 'Discount input value (% or currency amount per discount_type).';
COMMENT ON COLUMN public.internal_order_items.discount_type IS 'Line discount mode: percent or flat.';
COMMENT ON COLUMN public.internal_order_items.discount_value IS 'Discount input value (% or currency amount per discount_type).';

UPDATE public.po_items
SET discount_type = 'percent',
    discount_value = COALESCE(discount_percent, 0)
WHERE discount_value IS NULL OR discount_value = 0;

UPDATE public.internal_order_items
SET discount_type = 'percent',
    discount_value = COALESCE(discount_percent, 0)
WHERE discount_value IS NULL OR discount_value = 0;
