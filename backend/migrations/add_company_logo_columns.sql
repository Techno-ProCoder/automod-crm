-- Migration: Add company logo columns to companies table
-- Run this SQL in your Supabase SQL Editor to enable company logo upload functionality

-- Add logo columns to companies table
ALTER TABLE public.companies 
ADD COLUMN IF NOT EXISTS logo_file_name VARCHAR(255),
ADD COLUMN IF NOT EXISTS logo_original_name VARCHAR(255),
ADD COLUMN IF NOT EXISTS logo_file_path TEXT,
ADD COLUMN IF NOT EXISTS logo_file_size BIGINT,
ADD COLUMN IF NOT EXISTS logo_mime_type VARCHAR(100),
ADD COLUMN IF NOT EXISTS logo_updated_at TIMESTAMP WITH TIME ZONE,
ADD COLUMN IF NOT EXISTS logo_updated_by INTEGER REFERENCES public.users(id);

-- Add comments for documentation
COMMENT ON COLUMN public.companies.logo_file_name IS 'Unique file name for the company logo stored on disk';
COMMENT ON COLUMN public.companies.logo_original_name IS 'Original file name uploaded by user';
COMMENT ON COLUMN public.companies.logo_file_path IS 'Full path to the logo file on server';
COMMENT ON COLUMN public.companies.logo_file_size IS 'File size in bytes';
COMMENT ON COLUMN public.companies.logo_mime_type IS 'MIME type of the logo image (image/png, image/jpeg, etc.)';
COMMENT ON COLUMN public.companies.logo_updated_at IS 'Timestamp when logo was last updated';
COMMENT ON COLUMN public.companies.logo_updated_by IS 'User ID who last updated the logo';

-- Create index for faster lookups (optional but recommended)
CREATE INDEX IF NOT EXISTS idx_companies_logo_file_name ON public.companies(logo_file_name) WHERE logo_file_name IS NOT NULL;

-- Verify the columns were added
SELECT column_name, data_type, is_nullable
FROM information_schema.columns
WHERE table_schema = 'public' 
  AND table_name = 'companies'
  AND column_name LIKE 'logo_%'
ORDER BY ordinal_position;
