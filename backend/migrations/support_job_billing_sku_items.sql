-- Migration: Support Items Used (SKU) in Job Billing
-- Run this in Supabase SQL Editor if your database doesn't already have these structures.
-- Safe to run multiple times (idempotent).

-- 1. Ensure sku_services table exists (links SKUs to services for "Items Used" dropdown)
CREATE TABLE IF NOT EXISTS public.sku_services (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id),
  sku_id UUID NOT NULL REFERENCES public.skus(id) ON DELETE CASCADE,
  service_id UUID NOT NULL REFERENCES public.services(id),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT now(),
  CONSTRAINT sku_services_sku_service_unique UNIQUE (sku_id, service_id)
);

CREATE INDEX IF NOT EXISTS idx_sku_services_sku_id ON public.sku_services(sku_id);
CREATE INDEX IF NOT EXISTS idx_sku_services_service_id ON public.sku_services(service_id);
CREATE INDEX IF NOT EXISTS idx_sku_services_company_id ON public.sku_services(company_id);

-- 2. Ensure stock_txns has job_id (for absolute consumption deduction audit trail)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'stock_txns' AND column_name = 'job_id'
  ) THEN
    ALTER TABLE public.stock_txns ADD COLUMN job_id INTEGER REFERENCES public.jobs(id);
    CREATE INDEX IF NOT EXISTS idx_stock_txns_job_id ON public.stock_txns(job_id);
  END IF;
END $$;

-- 3. Ensure invoice_items has sku_id (for linking invoice lines to SKUs)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'invoice_items' AND column_name = 'sku_id'
  ) THEN
    ALTER TABLE public.invoice_items ADD COLUMN sku_id UUID REFERENCES public.skus(id);
  END IF;
END $$;

-- 4. Ensure stock table exists at location (for deduction)
-- stock table is typically created by inventory setup; no change needed here.

-- 5. Optional: line-level consumption snapshot on invoice_items (not required if you use SKU.consumption at job completion)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'invoice_items' AND column_name = 'consumption'
  ) THEN
    ALTER TABLE public.invoice_items
    ADD COLUMN consumption VARCHAR(20) DEFAULT 'absolute'
    CHECK (consumption IN ('absolute', 'partial'));
  END IF;
END $$;
