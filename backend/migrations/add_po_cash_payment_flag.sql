-- Migration: Add cash payment flag to purchase_orders
-- Description: Stores whether a PO is marked as cash payment; cash payment forces tax to 0 in Tier-6 creation/update.
-- Date: 2026-05-01

ALTER TABLE public.purchase_orders
ADD COLUMN IF NOT EXISTS is_cash_payment boolean DEFAULT false;

CREATE INDEX IF NOT EXISTS idx_purchase_orders_is_cash_payment
ON public.purchase_orders(is_cash_payment);

