-- ============================================
-- FIX: Add user_id column to staff table
-- ============================================
-- This script adds the missing user_id column to the staff table
-- Run this in Supabase SQL Editor

-- Add user_id column if it doesn't exist
DO $$
BEGIN
    -- Check if column exists
    IF NOT EXISTS (
        SELECT 1 
        FROM information_schema.columns 
        WHERE table_name = 'staff' 
        AND column_name = 'user_id'
    ) THEN
        -- Add the column
        ALTER TABLE staff 
        ADD COLUMN user_id INTEGER REFERENCES users(id) ON DELETE SET NULL;
        
        -- Add index for performance
        CREATE INDEX IF NOT EXISTS idx_staff_user ON staff(user_id);
        
        RAISE NOTICE 'Column user_id added to staff table';
    ELSE
        RAISE NOTICE 'Column user_id already exists in staff table';
    END IF;
END $$;

-- Verify the column was added
SELECT 
    column_name, 
    data_type, 
    is_nullable,
    column_default
FROM information_schema.columns 
WHERE table_name = 'staff' 
AND column_name = 'user_id';

-- Create a view to easily see the relationship
CREATE OR REPLACE VIEW users_staff_link AS
SELECT 
    u.id as user_id,
    u.name as user_name,
    u.email as user_email,
    u.tier_level as user_tier,
    u.company_id as user_company_id,
    s.id as staff_id,
    s.first_name || ' ' || s.last_name as staff_name,
    s.role as staff_role,
    s.company_id as staff_company_id
FROM users u
LEFT JOIN staff s ON s.user_id = u.id
WHERE u.company_id IS NOT NULL;

-- Show the view
SELECT * FROM users_staff_link LIMIT 10;
