-- Migration: Create job_service_mid_inspections table
-- This table tracks MID service inspection scheduling for the 50% task pending notification
-- Ensures idempotent notification delivery and survives server restarts

CREATE TABLE IF NOT EXISTS public.job_service_mid_inspections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL,
  location_id UUID,
  job_id INTEGER NOT NULL,
  service_id UUID NOT NULL,
  service_name VARCHAR(255) NOT NULL,
  
  -- When the first step of this service started
  service_started_at TIMESTAMP WITH TIME ZONE NOT NULL,
  
  -- The ideal duration for this service (from services.duration_minutes)
  ideal_duration_minutes INTEGER NOT NULL,
  
  -- When the MID inspection notification should trigger (started_at + ideal_duration * 0.5)
  trigger_at TIMESTAMP WITH TIME ZONE NOT NULL,
  
  -- Optional: Assigned MID inspector (T3/T4 staff)
  -- If NULL, notification will broadcast to tiers [3, 4]
  mid_inspector_user_id INTEGER,
  mid_inspector_tier INTEGER,
  
  -- Notification tracking
  notification_sent_at TIMESTAMP WITH TIME ZONE,
  notification_id UUID,
  
  -- Service completion tracking (if service completes before 50%, skip notification)
  service_completed_at TIMESTAMP WITH TIME ZONE,
  
  -- Timestamps
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
  
  -- Foreign key constraints
  CONSTRAINT job_service_mid_inspections_company_id_fkey 
    FOREIGN KEY (company_id) REFERENCES public.companies(id) ON DELETE CASCADE,
  CONSTRAINT job_service_mid_inspections_location_id_fkey 
    FOREIGN KEY (location_id) REFERENCES public.locations(id) ON DELETE SET NULL,
  CONSTRAINT job_service_mid_inspections_job_id_fkey 
    FOREIGN KEY (job_id) REFERENCES public.jobs(id) ON DELETE CASCADE,
  CONSTRAINT job_service_mid_inspections_service_id_fkey 
    FOREIGN KEY (service_id) REFERENCES public.services(id) ON DELETE CASCADE,
  
  -- Unique constraint: only one MID inspection record per job+service
  CONSTRAINT job_service_mid_inspections_job_service_unique 
    UNIQUE (job_id, service_id)
);

-- Create indexes for efficient querying
CREATE INDEX IF NOT EXISTS idx_job_service_mid_inspections_company_id 
  ON public.job_service_mid_inspections(company_id);

CREATE INDEX IF NOT EXISTS idx_job_service_mid_inspections_job_id 
  ON public.job_service_mid_inspections(job_id);

CREATE INDEX IF NOT EXISTS idx_job_service_mid_inspections_service_id 
  ON public.job_service_mid_inspections(service_id);

-- Index for the cron job query: find pending notifications that are due
CREATE INDEX IF NOT EXISTS idx_job_service_mid_inspections_pending_due 
  ON public.job_service_mid_inspections(trigger_at)
  WHERE notification_sent_at IS NULL AND service_completed_at IS NULL;

-- Index for location-based queries
CREATE INDEX IF NOT EXISTS idx_job_service_mid_inspections_location_id 
  ON public.job_service_mid_inspections(location_id);

-- Add comments for documentation
COMMENT ON TABLE public.job_service_mid_inspections IS 
  'Tracks MID service inspection scheduling - 50% task pending notification for T3/T4 inspectors';

COMMENT ON COLUMN public.job_service_mid_inspections.trigger_at IS 
  'When the notification should be sent: service_started_at + (ideal_duration_minutes * 0.5 minutes)';

COMMENT ON COLUMN public.job_service_mid_inspections.mid_inspector_user_id IS 
  'The assigned T3/T4 inspector user_id. If NULL, notification broadcasts to all T3/T4 staff at location';

COMMENT ON COLUMN public.job_service_mid_inspections.notification_sent_at IS 
  'When the MID inspection notification was sent. Used for idempotency - ensures exactly-once delivery';

COMMENT ON COLUMN public.job_service_mid_inspections.service_completed_at IS 
  'If service completes before 50% threshold, this is set to skip the notification';

