-- Add missing purchase order status values to the enum
-- These statuses are needed for the Tier 1 → Tier 1A approval workflow

DO $$ 
BEGIN
    -- Add 'pending' status (for POs submitted for approval)
    IF NOT EXISTS (
        SELECT 1 FROM pg_enum 
        WHERE enumlabel = 'pending' 
        AND enumtypid = (SELECT oid FROM pg_type WHERE typname = 'po_status')
    ) THEN
        ALTER TYPE po_status ADD VALUE 'pending';
    END IF;
    
    -- Add 'approved_tier1' status (for POs approved by Tier 1, awaiting Tier 1A)
    IF NOT EXISTS (
        SELECT 1 FROM pg_enum 
        WHERE enumlabel = 'approved_tier1' 
        AND enumtypid = (SELECT oid FROM pg_type WHERE typname = 'po_status')
    ) THEN
        ALTER TYPE po_status ADD VALUE 'approved_tier1';
    END IF;
    
    -- Add 'approved' status (for POs fully approved by Tier 1A)
    IF NOT EXISTS (
        SELECT 1 FROM pg_enum 
        WHERE enumlabel = 'approved' 
        AND enumtypid = (SELECT oid FROM pg_type WHERE typname = 'po_status')
    ) THEN
        ALTER TYPE po_status ADD VALUE 'approved';
    END IF;
END $$;

