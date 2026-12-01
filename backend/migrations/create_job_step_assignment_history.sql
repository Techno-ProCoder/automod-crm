-- Audit trail when job workflow stage assignee (staff or group) is changed via job edit (tier 1–3).
-- Run in Supabase SQL editor or psql after backup.

CREATE TABLE IF NOT EXISTS public.job_step_assignment_history (
  id UUID NOT NULL DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  job_id INTEGER NOT NULL REFERENCES public.jobs(id) ON DELETE CASCADE,
  location_id UUID REFERENCES public.locations(id) ON DELETE SET NULL,
  stage_index INTEGER NOT NULL DEFAULT 0,
  step_name TEXT,
  service_name TEXT,
  previous_staff_id INTEGER REFERENCES public.staff(id) ON DELETE SET NULL,
  previous_group_id UUID REFERENCES public.staff_groups(id) ON DELETE SET NULL,
  new_staff_id INTEGER REFERENCES public.staff(id) ON DELETE SET NULL,
  new_group_id UUID REFERENCES public.staff_groups(id) ON DELETE SET NULL,
  previous_assignee_display TEXT,
  new_assignee_display TEXT,
  changed_by_user_id INTEGER REFERENCES public.users(id) ON DELETE SET NULL,
  changed_by_name TEXT,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
  CONSTRAINT job_step_assignment_history_pkey PRIMARY KEY (id)
);

CREATE INDEX IF NOT EXISTS idx_job_step_assignment_history_job_id
  ON public.job_step_assignment_history(job_id);

CREATE INDEX IF NOT EXISTS idx_job_step_assignment_history_company_job
  ON public.job_step_assignment_history(company_id, job_id);

CREATE INDEX IF NOT EXISTS idx_job_step_assignment_history_created_at
  ON public.job_step_assignment_history(created_at DESC);

COMMENT ON TABLE public.job_step_assignment_history IS
  'Log of workflow stage staff/group assignment changes when a job is edited (e.g. tier 1–3).';
