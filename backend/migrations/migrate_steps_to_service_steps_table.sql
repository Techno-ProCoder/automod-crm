-- Migration: Move steps from services.steps JSONB column to service_steps table
-- This migration provides a clean data structure and allows removing the fallback code

-- Description:
-- Moves all service workflow steps from the JSONB column (services.steps) to the
-- normalized service_steps table. This is a one-way migration.

-- IMPORTANT: Backup your database before running this migration!
-- Run this query to backup services:
-- CREATE TABLE services_backup AS SELECT * FROM services;
-- CREATE TABLE service_steps_backup AS SELECT * FROM service_steps;

-- Step 1: Create migration function
CREATE OR REPLACE FUNCTION migrate_steps_to_service_steps_table()
RETURNS TABLE (
  service_id uuid,
  service_name text,
  steps_migrated integer,
  status text
) AS $$
DECLARE
  service_record RECORD;
  step_obj jsonb;
  step_index integer;
  inserted_count integer;
BEGIN
  -- Iterate through all services that have steps in JSONB column
  FOR service_record IN 
    SELECT s.id, s.name, s.company_id, s.steps 
    FROM public.services s
    WHERE s.steps IS NOT NULL 
      AND jsonb_typeof(s.steps) = 'array'
      AND jsonb_array_length(s.steps) > 0
  LOOP
    -- Check if service already has steps in service_steps table
    SELECT COUNT(*) INTO inserted_count
    FROM public.service_steps
    WHERE service_steps.service_id = service_record.id;
    
    IF inserted_count > 0 THEN
      -- Service already has steps in service_steps table, skip
      service_id := service_record.id;
      service_name := service_record.name;
      steps_migrated := 0;
      status := 'SKIPPED - Already has steps in service_steps table';
      RETURN NEXT;
      CONTINUE;
    END IF;
    
    -- Migrate steps from JSONB to service_steps table
    step_index := 0;
    FOR step_obj IN SELECT * FROM jsonb_array_elements(service_record.steps)
    LOOP
      step_index := step_index + 1;
      
      -- Handle both string and object formats
      IF jsonb_typeof(step_obj) = 'string' THEN
        -- String format: "RECEIVED – Keys dropped..."
        INSERT INTO public.service_steps (
          company_id,
          service_id,
          step_name,
          step_order,
          step_type,
          expertise_id,
          created_at
        ) VALUES (
          service_record.company_id,
          service_record.id,
          step_obj::text,
          step_index,
          'work',
          NULL,
          NOW()
        );
      ELSIF jsonb_typeof(step_obj) = 'object' THEN
        -- Object format: {"name": "RECEIVED", "expertise_id": "..."}
        INSERT INTO public.service_steps (
          company_id,
          service_id,
          step_name,
          step_order,
          step_type,
          expertise_id,
          created_at
        ) VALUES (
          service_record.company_id,
          service_record.id,
          COALESCE(step_obj->>'name', step_obj->>'step_name', 'Unnamed Step'),
          step_index,
          COALESCE(step_obj->>'step_type', 'work'),
          CASE 
            WHEN step_obj->>'expertise_id' IS NOT NULL AND step_obj->>'expertise_id' != 'null'
            THEN (step_obj->>'expertise_id')::uuid
            ELSE NULL
          END,
          NOW()
        );
      END IF;
    END LOOP;
    
    -- Return result for this service
    service_id := service_record.id;
    service_name := service_record.name;
    steps_migrated := step_index;
    status := 'SUCCESS';
    RETURN NEXT;
    
  END LOOP;
  
  RETURN;
END;
$$ LANGUAGE plpgsql;

-- Step 2: Run the migration and show results
SELECT * FROM migrate_steps_to_service_steps_table()
ORDER BY status, service_name;

-- Step 3: Verify migration
-- This query shows services with steps in both places (should be all of them after migration)
SELECT 
  s.id,
  s.name,
  jsonb_array_length(s.steps) as jsonb_step_count,
  COUNT(ss.id) as service_steps_count,
  CASE 
    WHEN jsonb_array_length(s.steps) = COUNT(ss.id) THEN '✓ Match'
    ELSE '✗ Mismatch'
  END as verification_status
FROM services s
LEFT JOIN service_steps ss ON ss.service_id = s.id
WHERE s.steps IS NOT NULL 
  AND jsonb_typeof(s.steps) = 'array'
  AND jsonb_array_length(s.steps) > 0
GROUP BY s.id, s.name, s.steps
ORDER BY verification_status DESC, s.name;

-- Step 4: OPTIONAL - Clean up JSONB column (only after verifying migration)
-- WARNING: This will remove the old data. Make sure you have a backup!
-- Uncomment the following lines to clean up:

-- -- Clear the steps JSONB column (keep the column for backward compatibility)
-- UPDATE public.services 
-- SET steps = '[]'::jsonb 
-- WHERE steps IS NOT NULL 
--   AND jsonb_typeof(steps) = 'array'
--   AND jsonb_array_length(steps) > 0;

-- -- Verify cleanup
-- SELECT 
--   COUNT(*) as services_with_jsonb_steps
-- FROM services 
-- WHERE steps IS NOT NULL 
--   AND jsonb_typeof(steps) = 'array'
--   AND jsonb_array_length(steps) > 0;
-- -- Should return 0

-- Step 5: Drop the migration function (cleanup)
DROP FUNCTION IF EXISTS migrate_steps_to_service_steps_table();

-- Migration Complete!
-- 
-- Next Steps:
-- 1. Verify all services have correct steps in service_steps table
-- 2. Test the application to ensure steps are displayed correctly
-- 3. After confirming everything works, you can optionally clean up the JSONB column
-- 4. Eventually, remove the fallback code from the controllers














