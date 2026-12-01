-- Migration: Change sku_category from ENUM to TEXT
-- This allows creating custom/dynamic categories
-- Run this ONCE in your Supabase SQL Editor

-- Step 1: Add a new text column
ALTER TABLE skus ADD COLUMN category_new TEXT;

-- Step 2: Copy data from old column to new column
UPDATE skus SET category_new = category::TEXT;

-- Step 3: Drop the old column
ALTER TABLE skus DROP COLUMN category;

-- Step 4: Rename the new column to category
ALTER TABLE skus RENAME COLUMN category_new TO category;

-- Step 5: Add NOT NULL constraint (optional - uncomment if you want category to be required)
-- ALTER TABLE skus ALTER COLUMN category SET NOT NULL;

-- Verify the change
SELECT column_name, data_type 
FROM information_schema.columns 
WHERE table_name = 'skus' AND column_name = 'category';

-- After running this migration, you can create SKUs with any category value!
