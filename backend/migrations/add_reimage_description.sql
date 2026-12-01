-- Add reimage_description column to jobs table
-- This field stores the description of what went wrong with the previous job
-- when creating a reimage job

ALTER TABLE jobs 
ADD COLUMN IF NOT EXISTS reimage_description TEXT;

COMMENT ON COLUMN jobs.reimage_description IS 'Optional description of issues with the original job that led to this reimage';
