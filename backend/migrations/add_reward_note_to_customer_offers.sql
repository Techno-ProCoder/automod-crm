-- Migration: Add reward_note to customer_offers (reason "why give offer" when granting)
ALTER TABLE public.customer_offers
ADD COLUMN IF NOT EXISTS reward_note text;
