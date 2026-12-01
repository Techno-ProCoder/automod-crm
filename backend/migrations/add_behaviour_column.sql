-- Migration: Add 'behaviour' column to customers table
-- This migration adds the 'behaviour' column if it doesn't exist
-- The column stores customer behavior tags (e.g., 'VIP', 'Premium', 'Normal')

-- Check if the column exists, if not add it
DO $$ 
BEGIN
    -- Check if 'behaviour' column exists
    IF NOT EXISTS (
        SELECT 1 
        FROM information_schema.columns 
        WHERE table_name = 'customers' 
        AND column_name = 'behaviour'
    ) THEN
        -- Add the 'behaviour' column
        ALTER TABLE customers 
        ADD COLUMN behaviour VARCHAR(100);
        
        -- If 'behavior' column exists, copy its data to 'behaviour'
        IF EXISTS (
            SELECT 1 
            FROM information_schema.columns 
            WHERE table_name = 'customers' 
            AND column_name = 'behavior'
        ) THEN
            UPDATE customers 
            SET behaviour = behavior 
            WHERE behavior IS NOT NULL;
        END IF;
        
        RAISE NOTICE 'Column "behaviour" added successfully to customers table';
    ELSE
        RAISE NOTICE 'Column "behaviour" already exists in customers table';
    END IF;
END $$;

-- Alternative: If you want to rename 'behavior' to 'behaviour' instead of having both:
-- ALTER TABLE customers RENAME COLUMN behavior TO behaviour;




