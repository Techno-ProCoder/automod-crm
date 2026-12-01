-- Job status semantics (aligned with live schema):
--   jobs.status  = character varying (no enum) — stores free-form values
--   jobs.details = text (JSON string) — may contain job_start_time
--   jobs.stages  = jsonb
--
--   not_started = job created, work has not begun
--   waiting     = job started, but no step is currently in progress (between steps)
--   in_progress = at least one step is currently in progress
--
-- Run this on Supabase / Postgres against your live database.

-- Default for new rows
ALTER TABLE public.jobs
  ALTER COLUMN status SET DEFAULT 'not_started';

-- 1) Never-started jobs labelled Waiting / pending / Waiting → not_started
--    details is TEXT; avoid hard jsonb cast failures with a loose presence check.
UPDATE public.jobs
SET status = 'not_started',
    updated_at = NOW()
WHERE LOWER(REPLACE(TRIM(status), ' ', '_')) IN ('waiting', 'pending')
  AND (
    details IS NULL
    OR TRIM(details) = ''
    OR details NOT ILIKE '%"job_start_time"%'
    OR details ~* '"job_start_time"\s*:\s*null'
  );

-- 2) in_progress jobs that already started, but have no active stage/assignment → waiting
UPDATE public.jobs j
SET status = 'waiting',
    updated_at = NOW()
WHERE LOWER(REPLACE(TRIM(j.status), ' ', '_')) = 'in_progress'
  AND j.details IS NOT NULL
  AND TRIM(j.details) <> ''
  AND j.details ILIKE '%"job_start_time"%'
  AND j.details !~* '"job_start_time"\s*:\s*null'
  AND NOT EXISTS (
    SELECT 1
    FROM jsonb_array_elements(COALESCE(j.stages, '[]'::jsonb)) AS stage
    WHERE LOWER(REPLACE(TRIM(COALESCE(stage->>'status', '')), ' ', '_')) = 'in_progress'
  )
  AND NOT EXISTS (
    SELECT 1
    FROM public.job_step_assignments a
    WHERE a.job_id = j.id
      AND LOWER(REPLACE(TRIM(COALESCE(a.status, '')), ' ', '_')) = 'in_progress'
  );
