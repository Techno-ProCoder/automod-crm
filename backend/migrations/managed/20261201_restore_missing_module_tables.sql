-- Restore additive tables required by currently mounted CRM modules. All
-- definitions are guarded so this migration is safe on partially provisioned DBs.

CREATE TABLE IF NOT EXISTS public.expertise (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  name VARCHAR NOT NULL,
  description TEXT,
  category VARCHAR,
  is_active BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by INTEGER REFERENCES public.users(id),
  CONSTRAINT expertise_unique_name_per_company UNIQUE (company_id, name)
);
CREATE INDEX IF NOT EXISTS idx_expertise_company_id ON public.expertise(company_id);
CREATE INDEX IF NOT EXISTS idx_expertise_category ON public.expertise(category);
CREATE INDEX IF NOT EXISTS idx_expertise_is_active ON public.expertise(is_active);

CREATE TABLE IF NOT EXISTS public.staff_groups (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  location_id UUID REFERENCES public.locations(id) ON DELETE SET NULL,
  name VARCHAR(255) NOT NULL,
  description TEXT,
  expertise_id UUID REFERENCES public.expertise(id) ON DELETE SET NULL,
  created_by INTEGER REFERENCES public.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_staff_groups_company_id ON public.staff_groups(company_id);
CREATE INDEX IF NOT EXISTS idx_staff_groups_location_id ON public.staff_groups(location_id);
CREATE INDEX IF NOT EXISTS idx_staff_groups_expertise_id ON public.staff_groups(expertise_id);

CREATE TABLE IF NOT EXISTS public.staff_group_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id UUID NOT NULL REFERENCES public.staff_groups(id) ON DELETE CASCADE,
  staff_id INTEGER NOT NULL REFERENCES public.staff(id) ON DELETE CASCADE,
  added_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  added_by INTEGER REFERENCES public.users(id) ON DELETE SET NULL,
  CONSTRAINT staff_group_members_unique UNIQUE (group_id, staff_id)
);
CREATE INDEX IF NOT EXISTS idx_staff_group_members_group_id ON public.staff_group_members(group_id);
CREATE INDEX IF NOT EXISTS idx_staff_group_members_staff_id ON public.staff_group_members(staff_id);

CREATE TABLE IF NOT EXISTS public.staff_group_membership_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  group_id UUID NOT NULL REFERENCES public.staff_groups(id) ON DELETE CASCADE,
  staff_id INTEGER NOT NULL REFERENCES public.staff(id) ON DELETE CASCADE,
  previous_group_id UUID REFERENCES public.staff_groups(id) ON DELETE SET NULL,
  joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  left_at TIMESTAMPTZ,
  added_by INTEGER REFERENCES public.users(id) ON DELETE SET NULL,
  removed_by INTEGER REFERENCES public.users(id) ON DELETE SET NULL,
  change_reason TEXT
);
CREATE INDEX IF NOT EXISTS idx_sgmh_group_id ON public.staff_group_membership_history(group_id);
CREATE INDEX IF NOT EXISTS idx_sgmh_staff_id ON public.staff_group_membership_history(staff_id);
CREATE INDEX IF NOT EXISTS idx_sgmh_company_id ON public.staff_group_membership_history(company_id);
CREATE INDEX IF NOT EXISTS idx_sgmh_active ON public.staff_group_membership_history(staff_id) WHERE left_at IS NULL;

CREATE TABLE IF NOT EXISTS public.staff_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id),
  staff_id INTEGER NOT NULL REFERENCES public.staff(id),
  document_name VARCHAR NOT NULL,
  original_file_name VARCHAR NOT NULL,
  file_name VARCHAR NOT NULL,
  file_path TEXT NOT NULL,
  file_size BIGINT NOT NULL,
  mime_type VARCHAR NOT NULL,
  document_type VARCHAR DEFAULT 'general',
  description TEXT,
  uploaded_by INTEGER NOT NULL REFERENCES public.users(id),
  uploaded_by_name VARCHAR,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_staff_documents_company ON public.staff_documents(company_id);
CREATE INDEX IF NOT EXISTS idx_staff_documents_staff ON public.staff_documents(staff_id);

CREATE TABLE IF NOT EXISTS public.document_access_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id),
  requested_by INTEGER NOT NULL REFERENCES public.users(id),
  requested_by_name VARCHAR,
  requested_by_tier INTEGER NOT NULL,
  target_staff_id INTEGER NOT NULL REFERENCES public.staff(id),
  target_staff_name VARCHAR,
  target_staff_tier INTEGER,
  status VARCHAR NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'rejected')),
  approved_by INTEGER REFERENCES public.users(id),
  approved_by_name VARCHAR,
  approved_at TIMESTAMPTZ,
  rejection_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_document_access_requests_company ON public.document_access_requests(company_id);
CREATE INDEX IF NOT EXISTS idx_document_access_requests_target ON public.document_access_requests(target_staff_id);

CREATE TABLE IF NOT EXISTS public.company_expenses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id),
  location_id UUID NOT NULL REFERENCES public.locations(id),
  title TEXT NOT NULL,
  description TEXT,
  category TEXT,
  amount NUMERIC NOT NULL DEFAULT 0,
  expense_date DATE NOT NULL,
  payment_method TEXT,
  created_by INTEGER REFERENCES public.users(id),
  updated_by INTEGER REFERENCES public.users(id),
  bill_file_name TEXT,
  bill_file_path TEXT,
  bill_original_name TEXT,
  bill_mime_type TEXT,
  bill_file_size BIGINT,
  bill_storage_format TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_company_expenses_company_location ON public.company_expenses(company_id, location_id);
CREATE INDEX IF NOT EXISTS idx_company_expenses_expense_date ON public.company_expenses(company_id, expense_date DESC);

CREATE TABLE IF NOT EXISTS public.refunds (
  id SERIAL PRIMARY KEY,
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  location_id UUID REFERENCES public.locations(id) ON DELETE SET NULL,
  job_id INTEGER NOT NULL REFERENCES public.jobs(id) ON DELETE CASCADE,
  invoice_id INTEGER REFERENCES public.invoices(id) ON DELETE SET NULL,
  refund_amount NUMERIC(10, 2) NOT NULL DEFAULT 0,
  original_amount NUMERIC(10, 2) NOT NULL DEFAULT 0,
  refund_reason TEXT,
  refund_method VARCHAR(50),
  status VARCHAR(20) DEFAULT 'completed',
  refunded_by INTEGER REFERENCES public.users(id) ON DELETE SET NULL,
  approved_by INTEGER REFERENCES public.users(id) ON DELETE SET NULL,
  refund_date TIMESTAMPTZ DEFAULT NOW(),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_refunds_company_id ON public.refunds(company_id);
CREATE INDEX IF NOT EXISTS idx_refunds_location_id ON public.refunds(location_id);
CREATE INDEX IF NOT EXISTS idx_refunds_job_id ON public.refunds(job_id);
CREATE INDEX IF NOT EXISTS idx_refunds_invoice_id ON public.refunds(invoice_id);
CREATE INDEX IF NOT EXISTS idx_refunds_refund_date ON public.refunds(refund_date);
CREATE INDEX IF NOT EXISTS idx_refunds_status ON public.refunds(status);
CREATE INDEX IF NOT EXISTS idx_refunds_refunded_by ON public.refunds(refunded_by);

ALTER TABLE public.jobs ADD COLUMN IF NOT EXISTS is_refunded BOOLEAN DEFAULT FALSE;
ALTER TABLE public.jobs ADD COLUMN IF NOT EXISTS refund_amount NUMERIC(10, 2) DEFAULT 0;
ALTER TABLE public.jobs ADD COLUMN IF NOT EXISTS refund_date TIMESTAMPTZ;
ALTER TABLE public.jobs ADD COLUMN IF NOT EXISTS refund_reason TEXT;
ALTER TABLE public.jobs ADD COLUMN IF NOT EXISTS refunded_by INTEGER REFERENCES public.users(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_jobs_is_refunded ON public.jobs(is_refunded) WHERE is_refunded = TRUE;

-- Normalized service steps are used by assignments, inspections, and timers.
ALTER TABLE public.services
  ADD COLUMN IF NOT EXISTS steps JSONB NOT NULL DEFAULT '[]'::JSONB;

CREATE TABLE IF NOT EXISTS public.service_steps (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  service_id UUID NOT NULL REFERENCES public.services(id) ON DELETE CASCADE,
  step_name TEXT NOT NULL,
  step_order INTEGER NOT NULL DEFAULT 0,
  step_type TEXT NOT NULL DEFAULT 'work',
  expertise_id UUID REFERENCES public.expertise(id) ON DELETE SET NULL,
  estimated_duration_minutes INTEGER,
  is_required BOOLEAN NOT NULL DEFAULT TRUE,
  description TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT service_steps_service_order_unique UNIQUE (service_id, step_order)
);
CREATE INDEX IF NOT EXISTS idx_service_steps_company_service_order
  ON public.service_steps(company_id, service_id, step_order);

-- Backfill normalized rows from legacy JSON steps without altering the source.
INSERT INTO public.service_steps
  (company_id, service_id, step_name, step_order, step_type, expertise_id)
SELECT s.company_id, s.id,
       CASE WHEN jsonb_typeof(step.value) = 'string'
         THEN step.value #>> '{}'
         ELSE COALESCE(step.value->>'name', step.value->>'step_name', 'Unnamed Step')
       END,
       step.ordinality::INTEGER,
       COALESCE(NULLIF(step.value->>'step_type', ''), 'work'),
       CASE WHEN (step.value->>'expertise_id') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
         THEN (step.value->>'expertise_id')::UUID ELSE NULL END
FROM public.services s
CROSS JOIN LATERAL jsonb_array_elements(
  CASE WHEN jsonb_typeof(s.steps) = 'array' THEN s.steps ELSE '[]'::JSONB END
) WITH ORDINALITY AS step(value, ordinality)
WHERE NOT EXISTS (
  SELECT 1 FROM public.service_steps existing
  WHERE existing.service_id = s.id AND existing.step_order = step.ordinality::INTEGER
);

CREATE TABLE IF NOT EXISTS public.job_step_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  location_id UUID REFERENCES public.locations(id) ON DELETE SET NULL,
  job_id INTEGER NOT NULL REFERENCES public.jobs(id) ON DELETE CASCADE,
  service_step_id UUID REFERENCES public.service_steps(id) ON DELETE SET NULL,
  assigned_staff_id INTEGER REFERENCES public.staff(id) ON DELETE SET NULL,
  step_order INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'assigned',
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  duration_minutes INTEGER,
  notes TEXT,
  assigned_by INTEGER REFERENCES public.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_job_step_assignments_job ON public.job_step_assignments(job_id);
CREATE INDEX IF NOT EXISTS idx_job_step_assignments_staff ON public.job_step_assignments(assigned_staff_id);
CREATE INDEX IF NOT EXISTS idx_job_step_assignments_service_step ON public.job_step_assignments(service_step_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_job_step_assignments_job_service_step
  ON public.job_step_assignments(job_id, service_step_id) WHERE service_step_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.job_step_group_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  location_id UUID REFERENCES public.locations(id) ON DELETE SET NULL,
  job_step_assignment_id UUID NOT NULL REFERENCES public.job_step_assignments(id) ON DELETE CASCADE,
  staff_group_id UUID NOT NULL REFERENCES public.staff_groups(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'active',
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(job_step_assignment_id, staff_group_id)
);
CREATE INDEX IF NOT EXISTS idx_jsga_job_step ON public.job_step_group_assignments(job_step_assignment_id);
CREATE INDEX IF NOT EXISTS idx_jsga_group ON public.job_step_group_assignments(staff_group_id);

CREATE TABLE IF NOT EXISTS public.job_step_group_member_snapshots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  job_step_group_assignment_id UUID NOT NULL REFERENCES public.job_step_group_assignments(id) ON DELETE CASCADE,
  group_id UUID NOT NULL REFERENCES public.staff_groups(id) ON DELETE CASCADE,
  staff_id INTEGER NOT NULL REFERENCES public.staff(id) ON DELETE CASCADE,
  staff_first_name TEXT,
  staff_last_name TEXT,
  snapshotted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(job_step_group_assignment_id, staff_id)
);

CREATE TABLE IF NOT EXISTS public.job_step_assignment_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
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
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_job_step_assignment_history_job_id
  ON public.job_step_assignment_history(job_id);
CREATE INDEX IF NOT EXISTS idx_job_step_assignment_history_company_job
  ON public.job_step_assignment_history(company_id, job_id);

CREATE TABLE IF NOT EXISTS public.job_step_timings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  location_id UUID REFERENCES public.locations(id) ON DELETE SET NULL,
  job_id INTEGER NOT NULL REFERENCES public.jobs(id) ON DELETE CASCADE,
  service_name VARCHAR(255),
  step_index INTEGER,
  step_name VARCHAR(255) NOT NULL,
  staff_id INTEGER REFERENCES public.staff(id) ON DELETE SET NULL,
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  duration_minutes INTEGER,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_job_step_timings_company_id ON public.job_step_timings(company_id);
CREATE INDEX IF NOT EXISTS idx_job_step_timings_job_id ON public.job_step_timings(job_id);
CREATE INDEX IF NOT EXISTS idx_job_step_timings_staff_id ON public.job_step_timings(staff_id);
CREATE INDEX IF NOT EXISTS idx_job_step_timings_started_at ON public.job_step_timings(started_at);
