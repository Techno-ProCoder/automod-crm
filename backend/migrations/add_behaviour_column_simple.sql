-- Simple SQL to add 'behaviour' column to customers table
-- Run this in your Supabase SQL Editor

-- Add the 'behaviour' column if it doesn't exist
ALTER TABLE customers 
ADD COLUMN IF NOT EXISTS behaviour VARCHAR(100);

-- If you have a 'behavior' column and want to copy its data:
-- UPDATE customers SET behaviour = behavior WHERE behavior IS NOT NULL AND behaviour IS NULL;




