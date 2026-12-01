-- ============================================
-- Database Migration: Add due_date to invoices table
-- Created: 2026-01-26
-- Description: Adds due_date column to invoices table for customer payment tracking
-- ============================================

-- Add due_date to invoices table for customer payment tracking
DO $$ 
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_name = 'invoices' AND column_name = 'due_date'
    ) THEN
        ALTER TABLE invoices ADD COLUMN due_date DATE;
        COMMENT ON COLUMN invoices.due_date IS 'Payment due date for customer payment tracking notifications';
        
        -- Create index for efficient querying of due payments
        CREATE INDEX IF NOT EXISTS idx_invoices_due_date ON invoices(due_date) 
        WHERE due_date IS NOT NULL AND status IN ('pending', 'partial');
    END IF;
END $$;

-- Success message
SELECT 'Migration completed successfully: Added due_date column to invoices table' as message;
