-- ============================================================================
-- ADD 'testing' CATEGORY TO sku_category ENUM
-- ============================================================================
-- Run this query in Supabase SQL Editor to add "testing" as a new category
-- ============================================================================

-- Method 1: Simple (if your PostgreSQL version supports it)
-- ALTER TYPE sku_category ADD VALUE IF NOT EXISTS 'testing';

-- Method 2: Safe method that checks first (recommended)
DO $$ 
BEGIN
  -- Check if 'testing' already exists in the enum
  IF NOT EXISTS (
    SELECT 1 FROM pg_enum 
    WHERE enumlabel = 'testing' 
    AND enumtypid = (SELECT oid FROM pg_type WHERE typname = 'sku_category')
  ) THEN
    -- Add the new value to the enum
    ALTER TYPE sku_category ADD VALUE 'testing';
    RAISE NOTICE '✅ Successfully added "testing" to sku_category enum';
  ELSE
    RAISE NOTICE 'ℹ️  Category "testing" already exists in sku_category enum';
  END IF;
END $$;

-- ============================================================================
-- VERIFICATION QUERY
-- ============================================================================
-- Run this to see all available categories:
SELECT enumlabel as category_name
FROM pg_enum 
WHERE enumtypid = (SELECT oid FROM pg_type WHERE typname = 'sku_category')
ORDER BY enumsortorder;














