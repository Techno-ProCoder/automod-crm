-- Persist priority surcharge on warehouse bills (internal order receipts)
ALTER TABLE public.order_receipts
  ADD COLUMN IF NOT EXISTS priority_charge numeric DEFAULT 0;

COMMENT ON COLUMN public.order_receipts.priority_charge IS 'Priority handling charge copied from internal_orders when the receipt is sent.';
