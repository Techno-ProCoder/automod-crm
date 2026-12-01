-- Migration: Create job_step_group_member_snapshots table
-- When a group is assigned to a job step, we snapshot current members here.
-- Past job views read from this table instead of live staff_group_members.

-- First, ensure job_step_group_assignments table exists (it may have been created outside migrations)
CREATE TABLE IF NOT EXISTS public.job_step_group_assignments (
  id UUID NOT NULL DEFAULT gen_random_uuid(),
  company_id UUID REFERENCES public.companies(id) ON DELETE CASCADE,
  location_id UUID REFERENCES public.locations(id) ON DELETE SET NULL,
  job_step_assignment_id UUID REFERENCES public.job_step_assignments(id) ON DELETE CASCADE,
  staff_group_id UUID REFERENCES public.staff_groups(id) ON DELETE CASCADE,
  status TEXT DEFAULT 'active',
  assigned_at TIMESTAMPTZ DEFAULT NOW(),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  CONSTRAINT job_step_group_assignments_pkey PRIMARY KEY (id)
);

CREATE INDEX IF NOT EXISTS idx_jsga_job_step ON public.job_step_group_assignments(job_step_assignment_id);
CREATE INDEX IF NOT EXISTS idx_jsga_group ON public.job_step_group_assignments(staff_group_id);

-- Now create the snapshots table
CREATE TABLE IF NOT EXISTS public.job_step_group_member_snapshots (
  id UUID NOT NULL DEFAULT gen_random_uuid(),
  job_step_group_assignment_id UUID NOT NULL REFERENCES public.job_step_group_assignments(id) ON DELETE CASCADE,
  group_id UUID NOT NULL REFERENCES public.staff_groups(id) ON DELETE CASCADE,
  staff_id INTEGER NOT NULL REFERENCES public.staff(id) ON DELETE CASCADE,
  staff_first_name TEXT,
  staff_last_name TEXT,
  snapshotted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT job_step_group_member_snapshots_pkey PRIMARY KEY (id)
);

-- Indexes for efficient querying
CREATE INDEX IF NOT EXISTS idx_jsgms_assignment ON public.job_step_group_member_snapshots(job_step_group_assignment_id);
CREATE INDEX IF NOT EXISTS idx_jsgms_group_id ON public.job_step_group_member_snapshots(group_id);
CREATE INDEX IF NOT EXISTS idx_jsgms_staff_id ON public.job_step_group_member_snapshots(staff_id);

-- Unique constraint to prevent duplicate snapshots
CREATE UNIQUE INDEX IF NOT EXISTS idx_jsgms_unique_member 
  ON public.job_step_group_member_snapshots(job_step_group_assignment_id, staff_id);

-- Comments for documentation
COMMENT ON TABLE public.job_step_group_member_snapshots IS 
  'Point-in-time snapshot of group members when a group is assigned to a job step - used to display correct members for past jobs';

COMMENT ON COLUMN public.job_step_group_member_snapshots.snapshotted_at IS
  'Timestamp when this snapshot was created (when group was assigned to job step)';
