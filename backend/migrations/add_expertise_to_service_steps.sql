-- Migration: Add expertise requirement to service workflow steps
-- Changes steps from array of strings to array of objects with step name and expertise_id

-- Description:
-- This migration transforms the steps column structure to support expertise requirements
-- 
-- Old structure: ["RECEIVED – Keys dropped...", "INSPECTION – ..."]
-- New structure: [{"name": "RECEIVED – Keys dropped...", "expertise_id": null}, {"name": "INSPECTION – ...", "expertise_id": null}]

-- Step 1: Create a function to migrate existing steps data
CREATE OR REPLACE FUNCTION migrate_service_steps_to_object_format()
RETURNS void AS $$
DECLARE
  service_record RECORD;
  old_steps jsonb;
  new_steps jsonb;
  step_text text;
BEGIN
  -- Iterate through all services that have steps
  FOR service_record IN 
    SELECT id, steps 
    FROM public.services 
    WHERE steps IS NOT NULL AND jsonb_array_length(steps) > 0
  LOOP
    old_steps := service_record.steps;
    new_steps := '[]'::jsonb;
    
    -- Loop through each step (assuming they are strings)
    FOR i IN 0..jsonb_array_length(old_steps) - 1 LOOP
      step_text := old_steps->i;
      
      -- Check if it's already an object (in case migration runs twice)
      IF jsonb_typeof(old_steps->i) = 'object' THEN
        new_steps := new_steps || (old_steps->i);
      ELSE
        -- Convert string to object format with null expertise_id
        new_steps := new_steps || jsonb_build_object(
          'name', step_text,
          'expertise_id', null
        );
      END IF;
    END LOOP;
    
    -- Update the service with new steps format
    UPDATE public.services 
    SET steps = new_steps 
    WHERE id = service_record.id;
    
    RAISE NOTICE 'Migrated service % with % steps', service_record.id, jsonb_array_length(new_steps);
  END LOOP;
  
  RAISE NOTICE 'Migration complete!';
END;
$$ LANGUAGE plpgsql;

-- Step 2: Run the migration
SELECT migrate_service_steps_to_object_format();

-- Step 3: Drop the migration function (cleanup)
DROP FUNCTION IF EXISTS migrate_service_steps_to_object_format();

-- Step 4: Update the comment to reflect new structure
COMMENT ON COLUMN public.services.steps IS 'Array of workflow step objects. Each object contains: {"name": "step description", "expertise_id": "uuid or null"}';

-- Example of new steps structure:
-- [
--   {"name": "RECEIVED – Keys dropped, job created, key tag assigned.", "expertise_id": null},
--   {"name": "INSPECTION – PRE AND POST Vehicle checked, damage noted, photos taken.", "expertise_id": "123e4567-e89b-12d3-a456-426614174000"},
--   {"name": "READY FOR PICKUP – Final clean and customer notified.", "expertise_id": null}
-- ]

-- Note: expertise_id can be null if no specific expertise is required for that step
-- When expertise_id is set, only staff with that expertise should be able to complete that step

-- Verification query (run after migration to check)
-- SELECT id, name, steps 
-- FROM public.services 
-- WHERE jsonb_array_length(steps) > 0 
-- LIMIT 5;

