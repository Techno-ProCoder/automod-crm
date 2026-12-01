-- Migration: Add is_priority_item flag to skus and sku_price_discount_approvals table
-- Priority items: any change to cost or discount_percent requires Tier 1A approval before it can be used.
-- Run this in Supabase SQL Editor. Safe to run multiple times (idempotent).

-- 1. Add is_priority_item to skus
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'skus' AND column_name = 'is_priority_item'
  ) THEN
    ALTER TABLE public.skus ADD COLUMN is_priority_item boolean DEFAULT false;
    COMMENT ON COLUMN public.skus.is_priority_item IS 'If true, any cost or discount change requires Tier 1A approval before taking effect.';
  END IF;
END $$;

-- 2. Create sku_price_discount_approvals table for pending changes
CREATE TABLE IF NOT EXISTS public.sku_price_discount_approvals (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL,
  sku_id uuid NOT NULL,
  field_changed varchar(50) NOT NULL CHECK (field_changed IN ('cost', 'discount_percent')),
  old_value numeric,
  new_value numeric NOT NULL,
  requested_by integer NOT NULL,
  requested_at timestamp with time zone DEFAULT now(),
  approved_by integer,
  approved_at timestamp with time zone,
  status varchar(20) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  rejection_reason text,
  created_at timestamp with time zone DEFAULT now(),
  updated_at timestamp with time zone DEFAULT now(),
  CONSTRAINT sku_price_discount_approvals_pkey PRIMARY KEY (id),
  CONSTRAINT sku_price_discount_approvals_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.companies(id),
  CONSTRAINT sku_price_discount_approvals_sku_id_fkey FOREIGN KEY (sku_id) REFERENCES public.skus(id),
  CONSTRAINT sku_price_discount_approvals_requested_by_fkey FOREIGN KEY (requested_by) REFERENCES public.users(id),
  CONSTRAINT sku_price_discount_approvals_approved_by_fkey FOREIGN KEY (approved_by) REFERENCES public.users(id)
);

CREATE INDEX IF NOT EXISTS idx_sku_price_discount_approvals_company_status 
  ON public.sku_price_discount_approvals(company_id, status);
CREATE INDEX IF NOT EXISTS idx_sku_price_discount_approvals_sku_id 
  ON public.sku_price_discount_approvals(sku_id);

COMMENT ON TABLE public.sku_price_discount_approvals IS 'Pending cost/discount changes for priority SKUs; requires Tier 1A approval.';
