-- Step-delay tracking (tier 4/5): uses existing columns on public.jobs:
--   delayed (boolean), delay_time (integer), delays (jsonb)
-- and existing public.job_delays for audit rows.
-- No new columns required. Optional index for report/dashboard queries.

COMMENT ON COLUMN public.jobs.delays IS
  'JSON array of delay events: at, stage_index, step_name, staff_id, delay_minutes, reason, source.';

COMMENT ON COLUMN public.jobs.delayed IS
  'True when at least one workflow stage in jobs.stages has status Delayed.';

CREATE INDEX IF NOT EXISTS idx_jobs_company_location_delayed
  ON public.jobs (company_id, location_id)
  WHERE delayed = true;

-- Optional one-time backfill: older rows may have status = 'delayed' without delayed = true
-- UPDATE public.jobs
-- SET delayed = true
-- WHERE LOWER(COALESCE(status::text, '')) = 'delayed'
--   AND (delayed IS DISTINCT FROM true);
