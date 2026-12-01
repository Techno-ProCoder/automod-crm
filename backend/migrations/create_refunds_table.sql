-- Migration: Create Refunds Table and Add Refund Fields to Jobs
-- Date: 2026-01-10
-- Updated to match actual database schema (UUID for company_id/location_id, INTEGER for job_id/invoice_id)

-- ============================================
-- 1. Create refunds table for tracking refund history
-- ============================================
CREATE TABLE IF NOT EXISTS public.refunds (
    id SERIAL PRIMARY KEY,
    company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
    location_id UUID REFERENCES public.locations(id) ON DELETE SET NULL,
    job_id INTEGER NOT NULL REFERENCES public.jobs(id) ON DELETE CASCADE,
    invoice_id INTEGER REFERENCES public.invoices(id) ON DELETE SET NULL,
    
    -- Refund details
    refund_amount DECIMAL(10, 2) NOT NULL DEFAULT 0,
    original_amount DECIMAL(10, 2) NOT NULL DEFAULT 0,  -- Total amount collected
    refund_reason TEXT,
    refund_method VARCHAR(50),  -- cash, card, bank_transfer, etc.
    
    -- Status
    status VARCHAR(20) DEFAULT 'completed',  -- pending, completed, cancelled
    
    -- Tracking
    refunded_by INTEGER REFERENCES public.users(id) ON DELETE SET NULL,
    approved_by INTEGER REFERENCES public.users(id) ON DELETE SET NULL,
    
    -- Timestamps
    refund_date TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- ============================================
-- 2. Add refund fields to jobs table (if they don't exist)
-- ============================================
DO $$ 
BEGIN
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'jobs' AND column_name = 'is_refunded') THEN
        ALTER TABLE public.jobs ADD COLUMN is_refunded BOOLEAN DEFAULT FALSE;
    END IF;
    
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'jobs' AND column_name = 'refund_amount') THEN
        ALTER TABLE public.jobs ADD COLUMN refund_amount DECIMAL(10, 2) DEFAULT 0;
    END IF;
    
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'jobs' AND column_name = 'refund_date') THEN
        ALTER TABLE public.jobs ADD COLUMN refund_date TIMESTAMP WITH TIME ZONE;
    END IF;
    
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'jobs' AND column_name = 'refund_reason') THEN
        ALTER TABLE public.jobs ADD COLUMN refund_reason TEXT;
    END IF;
    
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'jobs' AND column_name = 'refunded_by') THEN
        ALTER TABLE public.jobs ADD COLUMN refunded_by INTEGER REFERENCES public.users(id) ON DELETE SET NULL;
    END IF;
END $$;

-- ============================================
-- 3. Create indexes for better query performance
-- ============================================
CREATE INDEX IF NOT EXISTS idx_refunds_company_id ON public.refunds(company_id);
CREATE INDEX IF NOT EXISTS idx_refunds_location_id ON public.refunds(location_id);
CREATE INDEX IF NOT EXISTS idx_refunds_job_id ON public.refunds(job_id);
CREATE INDEX IF NOT EXISTS idx_refunds_invoice_id ON public.refunds(invoice_id);
CREATE INDEX IF NOT EXISTS idx_refunds_refund_date ON public.refunds(refund_date);
CREATE INDEX IF NOT EXISTS idx_refunds_status ON public.refunds(status);
CREATE INDEX IF NOT EXISTS idx_refunds_refunded_by ON public.refunds(refunded_by);

CREATE INDEX IF NOT EXISTS idx_jobs_is_refunded ON public.jobs(is_refunded) WHERE is_refunded = TRUE;

-- ============================================
-- 4. Comments for documentation
-- ============================================
COMMENT ON TABLE public.refunds IS 'Stores refund records for jobs';
COMMENT ON COLUMN public.refunds.refund_amount IS 'Amount refunded to customer';
COMMENT ON COLUMN public.refunds.original_amount IS 'Original amount collected for the job';
COMMENT ON COLUMN public.refunds.refund_reason IS 'Reason for the refund';
COMMENT ON COLUMN public.refunds.refund_method IS 'Payment method used for refund';
COMMENT ON COLUMN public.jobs.is_refunded IS 'Flag indicating if the job has been refunded';
COMMENT ON COLUMN public.jobs.refund_amount IS 'Total refund amount for the job';
