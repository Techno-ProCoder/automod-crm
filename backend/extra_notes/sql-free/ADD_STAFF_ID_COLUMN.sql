-- ============================================
-- FIX: Add staff_id column to user_activity_log
-- ============================================
-- This script adds the missing staff_id column to the user_activity_log table
-- Run this in Supabase SQL Editor

-- Add staff_id column if it doesn't exist
DO $$
BEGIN
    -- Check if column exists
    IF NOT EXISTS (
        SELECT 1 
        FROM information_schema.columns 
        WHERE table_name = 'user_activity_log' 
        AND column_name = 'staff_id'
    ) THEN
        -- Add the column
        ALTER TABLE user_activity_log 
        ADD COLUMN staff_id INTEGER REFERENCES staff(id) ON DELETE SET NULL;
        
        -- Add index for performance
        CREATE INDEX IF NOT EXISTS idx_activity_staff ON user_activity_log(staff_id);
        
        RAISE NOTICE 'Column staff_id added to user_activity_log table';
    ELSE
        RAISE NOTICE 'Column staff_id already exists in user_activity_log table';
    END IF;
END $$;

-- Verify the column was added
SELECT 
    column_name, 
    data_type, 
    is_nullable,
    column_default
FROM information_schema.columns 
WHERE table_name = 'user_activity_log' 
AND column_name = 'staff_id';



