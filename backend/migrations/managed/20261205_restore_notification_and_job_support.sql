-- Tables and columns used by active reminder, offers, manuals, and delay flows.

ALTER TABLE public.locations
  ADD COLUMN IF NOT EXISTS last_electrical_check TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS yellow_towels_last_replaced TIMESTAMPTZ;
ALTER TABLE public.purchase_orders ADD COLUMN IF NOT EXISTS due_date DATE;
ALTER TABLE public.notifications ADD COLUMN IF NOT EXISTS job_id INTEGER REFERENCES public.jobs(id) ON DELETE CASCADE;

CREATE TABLE IF NOT EXISTS public.daily_stock_reports (
  id BIGSERIAL PRIMARY KEY,
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  location_id UUID NOT NULL REFERENCES public.locations(id) ON DELETE CASCADE,
  report_date DATE NOT NULL,
  sku_id UUID REFERENCES public.skus(id) ON DELETE SET NULL,
  sku_name VARCHAR(255),
  category VARCHAR(100),
  opening_qty NUMERIC DEFAULT 0,
  closing_qty NUMERIC DEFAULT 0,
  discrepancy NUMERIC DEFAULT 0,
  is_electrical BOOLEAN NOT NULL DEFAULT FALSE,
  notes TEXT,
  created_by INTEGER REFERENCES public.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(company_id, location_id, report_date, sku_id)
);
CREATE INDEX IF NOT EXISTS idx_daily_stock_reports_company ON public.daily_stock_reports(company_id);
CREATE INDEX IF NOT EXISTS idx_daily_stock_reports_location ON public.daily_stock_reports(location_id);
CREATE INDEX IF NOT EXISTS idx_daily_stock_reports_date ON public.daily_stock_reports(report_date);
CREATE INDEX IF NOT EXISTS idx_daily_stock_reports_electrical ON public.daily_stock_reports(is_electrical) WHERE is_electrical = TRUE;

CREATE TABLE IF NOT EXISTS public.customer_reviews (
  id BIGSERIAL PRIMARY KEY,
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  location_id UUID REFERENCES public.locations(id) ON DELETE SET NULL,
  job_id INTEGER REFERENCES public.jobs(id) ON DELETE SET NULL,
  customer_id INTEGER REFERENCES public.customers(id) ON DELETE SET NULL,
  rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  feedback TEXT,
  service_quality INTEGER CHECK (service_quality BETWEEN 1 AND 5),
  staff_behaviour INTEGER CHECK (staff_behaviour BETWEEN 1 AND 5),
  value_for_money INTEGER CHECK (value_for_money BETWEEN 1 AND 5),
  is_resolved BOOLEAN NOT NULL DEFAULT FALSE,
  resolved_by INTEGER REFERENCES public.users(id) ON DELETE SET NULL,
  resolved_at TIMESTAMPTZ,
  resolution_notes TEXT,
  notification_sent BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_customer_reviews_company ON public.customer_reviews(company_id);
CREATE INDEX IF NOT EXISTS idx_customer_reviews_job ON public.customer_reviews(job_id);
CREATE INDEX IF NOT EXISTS idx_customer_reviews_low_rating ON public.customer_reviews(rating) WHERE rating <= 3;
CREATE INDEX IF NOT EXISTS idx_customer_reviews_unresolved ON public.customer_reviews(is_resolved) WHERE is_resolved = FALSE;

CREATE TABLE IF NOT EXISTS public.service_maintenance_schedules (
  id BIGSERIAL PRIMARY KEY,
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  customer_id INTEGER REFERENCES public.customers(id) ON DELETE SET NULL,
  vehicle_id INTEGER REFERENCES public.vehicles(id) ON DELETE SET NULL,
  job_id INTEGER REFERENCES public.jobs(id) ON DELETE SET NULL,
  service_type VARCHAR(50) NOT NULL,
  service_date DATE NOT NULL,
  next_due_date DATE NOT NULL,
  interval_months INTEGER NOT NULL,
  notifications_sent INTEGER NOT NULL DEFAULT 0,
  last_notification_at TIMESTAMPTZ,
  is_completed BOOLEAN NOT NULL DEFAULT FALSE,
  completed_job_id INTEGER REFERENCES public.jobs(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_maintenance_schedules_company ON public.service_maintenance_schedules(company_id);
CREATE INDEX IF NOT EXISTS idx_maintenance_schedules_customer ON public.service_maintenance_schedules(customer_id);
CREATE INDEX IF NOT EXISTS idx_maintenance_schedules_due ON public.service_maintenance_schedules(next_due_date) WHERE is_completed = FALSE;
CREATE INDEX IF NOT EXISTS idx_maintenance_schedules_type ON public.service_maintenance_schedules(service_type);

CREATE TABLE IF NOT EXISTS public.facility_check_logs (
  id BIGSERIAL PRIMARY KEY,
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  location_id UUID NOT NULL REFERENCES public.locations(id) ON DELETE CASCADE,
  check_type VARCHAR(50) NOT NULL,
  checked_by INTEGER REFERENCES public.users(id) ON DELETE SET NULL,
  check_time TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  status VARCHAR(20) NOT NULL DEFAULT 'pending',
  notes TEXT,
  issues_resolved BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_facility_checks_company ON public.facility_check_logs(company_id);
CREATE INDEX IF NOT EXISTS idx_facility_checks_location ON public.facility_check_logs(location_id);
CREATE INDEX IF NOT EXISTS idx_facility_checks_type ON public.facility_check_logs(check_type);
CREATE INDEX IF NOT EXISTS idx_facility_checks_time ON public.facility_check_logs(check_time);

CREATE TABLE IF NOT EXISTS public.ops_manuals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  title VARCHAR(255) NOT NULL,
  description TEXT,
  file_name VARCHAR(255) NOT NULL,
  original_file_name VARCHAR(255),
  file_size BIGINT,
  file_path TEXT NOT NULL,
  uploaded_by INTEGER REFERENCES public.users(id) ON DELETE SET NULL,
  uploaded_by_name VARCHAR(255),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_ops_manuals_company_id ON public.ops_manuals(company_id);
CREATE INDEX IF NOT EXISTS idx_ops_manuals_created_at ON public.ops_manuals(created_at DESC);

ALTER TABLE public.job_delays
  ADD COLUMN IF NOT EXISTS stage_index INTEGER,
  ADD COLUMN IF NOT EXISTS step_name TEXT,
  ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'stage_status',
  ADD COLUMN IF NOT EXISTS approval_status TEXT NOT NULL DEFAULT 'not_required',
  ADD COLUMN IF NOT EXISTS reviewed_by INTEGER REFERENCES public.users(id),
  ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS review_note TEXT,
  ADD COLUMN IF NOT EXISTS approval_audit JSONB NOT NULL DEFAULT '[]'::JSONB;
CREATE INDEX IF NOT EXISTS idx_job_delays_pending_company
  ON public.job_delays(company_id, reported_at DESC) WHERE approval_status = 'pending';

CREATE TABLE IF NOT EXISTS public.job_delay_approval_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  job_delay_id UUID NOT NULL REFERENCES public.job_delays(id) ON DELETE CASCADE,
  actor_user_id INTEGER NOT NULL REFERENCES public.users(id),
  action TEXT NOT NULL,
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_job_delay_approval_events_delay
  ON public.job_delay_approval_events(job_delay_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.job_offer_rewards (
  id BIGSERIAL PRIMARY KEY,
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  job_id INTEGER NOT NULL REFERENCES public.jobs(id) ON DELETE CASCADE,
  customer_offer_id UUID REFERENCES public.customer_offers(id) ON DELETE SET NULL,
  offer_id UUID,
  offer_name TEXT NOT NULL,
  quantity INTEGER NOT NULL DEFAULT 1 CHECK (quantity >= 1),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_job_offer_rewards_company_job ON public.job_offer_rewards(company_id, job_id);

CREATE TABLE IF NOT EXISTS public.job_offer_redemptions (
  id BIGSERIAL PRIMARY KEY,
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  job_id INTEGER NOT NULL REFERENCES public.jobs(id) ON DELETE CASCADE,
  customer_offer_id UUID REFERENCES public.customer_offers(id) ON DELETE SET NULL,
  offer_name TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_job_offer_redemptions_company_job ON public.job_offer_redemptions(company_id, job_id);
