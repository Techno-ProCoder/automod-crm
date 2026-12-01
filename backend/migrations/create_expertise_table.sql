-- Migration: Create expertise table for managing staff skills/expertise
-- This allows companies to define available expertise/skills that can be assigned to staff

-- Create expertise table
CREATE TABLE IF NOT EXISTS public.expertise (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  name character varying NOT NULL,
  description text,
  category character varying,
  is_active boolean DEFAULT true,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  created_by integer REFERENCES public.users(id),
  CONSTRAINT expertise_unique_name_per_company UNIQUE(company_id, name)
);

-- Create index for faster lookups
CREATE INDEX IF NOT EXISTS idx_expertise_company_id ON public.expertise(company_id);
CREATE INDEX IF NOT EXISTS idx_expertise_category ON public.expertise(category);
CREATE INDEX IF NOT EXISTS idx_expertise_is_active ON public.expertise(is_active);

-- Add comment to document the table
COMMENT ON TABLE public.expertise IS 'Defines available expertise/skills that can be assigned to staff members';
COMMENT ON COLUMN public.expertise.name IS 'Name of the expertise (e.g., "Window Tinting", "Ceramic Coating Expert")';
COMMENT ON COLUMN public.expertise.description IS 'Detailed description of the expertise';
COMMENT ON COLUMN public.expertise.category IS 'Category grouping (e.g., "Detailing", "Electronics", "Mechanical")';
COMMENT ON COLUMN public.expertise.is_active IS 'Whether this expertise is currently available for assignment';

-- Note: The staff table already has expertise_tags column (jsonb)
-- We'll store array of expertise IDs in that column
-- Example: expertise_tags = ["uuid1", "uuid2", "uuid3"]

