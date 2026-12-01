-- Migration: Create job_step_timings table for tracking step completion times
-- This table stores start and end times for each step of a job

CREATE TABLE IF NOT EXISTS public.job_step_timings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL,
  location_id UUID,
  job_id INTEGER NOT NULL,
  service_name VARCHAR(255),
  step_index INTEGER,
  step_name VARCHAR(255) NOT NULL,
  staff_id INTEGER,
  started_at TIMESTAMP WITH TIME ZONE,
  completed_at TIMESTAMP WITH TIME ZONE,
  duration_minutes INTEGER,
  notes TEXT,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
  
  CONSTRAINT job_step_timings_pkey PRIMARY KEY (id),
  CONSTRAINT job_step_timings_company_id_fkey FOREIGN KEY (company_id) 
    REFERENCES public.companies(id) ON DELETE CASCADE,
  CONSTRAINT job_step_timings_location_id_fkey FOREIGN KEY (location_id) 
    REFERENCES public.locations(id) ON DELETE SET NULL,
  CONSTRAINT job_step_timings_job_id_fkey FOREIGN KEY (job_id) 
    REFERENCES public.jobs(id) ON DELETE CASCADE,
  CONSTRAINT job_step_timings_staff_id_fkey FOREIGN KEY (staff_id) 
    REFERENCES public.staff(id) ON DELETE SET NULL
);

-- Create indexes for better query performance
CREATE INDEX IF NOT EXISTS idx_job_step_timings_company_id 
  ON public.job_step_timings(company_id);

CREATE INDEX IF NOT EXISTS idx_job_step_timings_job_id 
  ON public.job_step_timings(job_id);

CREATE INDEX IF NOT EXISTS idx_job_step_timings_staff_id 
  ON public.job_step_timings(staff_id);

CREATE INDEX IF NOT EXISTS idx_job_step_timings_job_staff 
  ON public.job_step_timings(job_id, staff_id);

-- Create index on started_at for time-based queries
CREATE INDEX IF NOT EXISTS idx_job_step_timings_started_at 
  ON public.job_step_timings(started_at);

-- Add comments for documentation
COMMENT ON TABLE public.job_step_timings IS 
  'Tracks start and end times for each service step assigned to staff members';

COMMENT ON COLUMN public.job_step_timings.duration_minutes IS 
  'Calculated duration in minutes (completed_at - started_at)';

COMMENT ON COLUMN public.job_step_timings.step_index IS 
  'Index of the step within the service steps array';
