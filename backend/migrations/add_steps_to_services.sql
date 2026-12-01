-- Migration: Add steps field to services table
-- This allows each service to have custom workflow steps

-- Add steps column to store array of step names for each service
ALTER TABLE public.services 
ADD COLUMN IF NOT EXISTS steps jsonb DEFAULT '[]'::jsonb;

-- Add comment to document the column
COMMENT ON COLUMN public.services.steps IS 'Array of workflow steps for this service (e.g., ["RECEIVED", "INSPECTION", "QC", "READY FOR PICKUP"])';

-- Example: Update existing services with default steps if needed
-- UPDATE public.services 
-- SET steps = '["RECEIVED", "INSPECTION", "IN PROGRESS", "QC", "READY FOR PICKUP"]'::jsonb 
-- WHERE steps = '[]'::jsonb;

