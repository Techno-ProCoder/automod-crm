-- Job workflow priority (high vs normal), used by direct job form and job details modal
ALTER TABLE public.jobs ADD COLUMN IF NOT EXISTS priority VARCHAR(50) DEFAULT 'normal';

COMMENT ON COLUMN public.jobs.priority IS 'Workflow priority: normal | high (UI: High priority toggle).';
