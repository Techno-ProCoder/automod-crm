-- Delay approval workflow (Tier 4/5 report → Tier 1–3 review)
-- Extends public.job_delays; optional event log for queries.

ALTER TABLE public.job_delays
  ADD COLUMN IF NOT EXISTS stage_index INTEGER,
  ADD COLUMN IF NOT EXISTS step_name TEXT,
  ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'stage_status',
  ADD COLUMN IF NOT EXISTS approval_status TEXT NOT NULL DEFAULT 'not_required',
  ADD COLUMN IF NOT EXISTS reviewed_by INTEGER REFERENCES public.users(id),
  ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS review_note TEXT,
  ADD COLUMN IF NOT EXISTS approval_audit JSONB NOT NULL DEFAULT '[]'::jsonb;

COMMENT ON COLUMN public.job_delays.approval_status IS
  'pending | approved | denied | not_required (e.g. auto duration overrun)';

COMMENT ON COLUMN public.job_delays.approval_audit IS
  'Append-only log: [{ at, user_id, action, note }] — submitted, approved, denied.';

CREATE INDEX IF NOT EXISTS idx_job_delays_pending_company
  ON public.job_delays (company_id, reported_at DESC)
  WHERE approval_status = 'pending';

CREATE TABLE IF NOT EXISTS public.job_delay_approval_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  job_delay_id UUID NOT NULL REFERENCES public.job_delays(id) ON DELETE CASCADE,
  actor_user_id INTEGER NOT NULL REFERENCES public.users(id),
  action TEXT NOT NULL,
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_job_delay_approval_events_delay
  ON public.job_delay_approval_events (job_delay_id, created_at DESC);
