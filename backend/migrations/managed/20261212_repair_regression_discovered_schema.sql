-- Columns exercised by authenticated route regression probes. All changes are additive.
ALTER TABLE public.reports
  ADD COLUMN IF NOT EXISTS report_type TEXT,
  ADD COLUMN IF NOT EXISTS title TEXT,
  ADD COLUMN IF NOT EXISTS report_data JSONB,
  ADD COLUMN IF NOT EXISTS generated_by INTEGER,
  ADD COLUMN IF NOT EXISTS status VARCHAR(32);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'reports_generated_by_fkey') THEN
    ALTER TABLE public.reports ADD CONSTRAINT reports_generated_by_fkey
      FOREIGN KEY (generated_by) REFERENCES public.users(id) ON DELETE SET NULL;
  END IF;
END $$;

ALTER TABLE public.attendance
  ADD COLUMN IF NOT EXISTS local_in_time TEXT,
  ADD COLUMN IF NOT EXISTS local_out_time TEXT;

ALTER TABLE public.late_checkins
  ADD COLUMN IF NOT EXISTS late_count_status VARCHAR(20) NOT NULL DEFAULT 'pending',
  ADD COLUMN IF NOT EXISTS late_count_reviewed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS late_count_reviewed_by INTEGER REFERENCES public.users(id) ON DELETE SET NULL;

ALTER TABLE public.jobs ADD COLUMN IF NOT EXISTS completed_at TIMESTAMPTZ;
UPDATE public.jobs
SET completed_at = updated_at
WHERE status = 'completed' AND completed_at IS NULL;

CREATE OR REPLACE FUNCTION public.set_job_completed_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.status = 'completed' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'completed') THEN
    NEW.completed_at := COALESCE(NEW.completed_at, NOW());
  ELSIF NEW.status IS DISTINCT FROM 'completed' THEN
    NEW.completed_at := NULL;
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS jobs_set_completed_at ON public.jobs;
CREATE TRIGGER jobs_set_completed_at
  BEFORE INSERT OR UPDATE OF status ON public.jobs
  FOR EACH ROW EXECUTE FUNCTION public.set_job_completed_at();

ALTER TABLE public.locations
  ADD COLUMN IF NOT EXISTS franchise_owner_id INTEGER REFERENCES public.staff(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS franchise_name TEXT;

ALTER TABLE public.locations
  ADD COLUMN IF NOT EXISTS street_address TEXT,
  ADD COLUMN IF NOT EXISTS city TEXT,
  ADD COLUMN IF NOT EXISTS state TEXT,
  ADD COLUMN IF NOT EXISTS zip_code TEXT;

UPDATE public.locations
SET street_address = COALESCE(street_address, address_json->>'street_address', address_json->>'street', address_json->>'address'),
    city = COALESCE(city, address_json->>'city'),
    state = COALESCE(state, address_json->>'state'),
    zip_code = COALESCE(zip_code, address_json->>'zip_code', address_json->>'postal_code')
WHERE address_json IS NOT NULL;

ALTER TABLE public.companies
  ADD COLUMN IF NOT EXISTS logo_file_name TEXT,
  ADD COLUMN IF NOT EXISTS logo_original_name TEXT,
  ADD COLUMN IF NOT EXISTS logo_file_path TEXT,
  ADD COLUMN IF NOT EXISTS logo_file_size BIGINT,
  ADD COLUMN IF NOT EXISTS logo_mime_type VARCHAR(100),
  ADD COLUMN IF NOT EXISTS logo_updated_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS logo_updated_by INTEGER REFERENCES public.users(id) ON DELETE SET NULL;

ALTER TABLE public.customers
  ADD COLUMN IF NOT EXISTS status VARCHAR(24) NOT NULL DEFAULT 'active';

ALTER TABLE public.vendors
  ADD COLUMN IF NOT EXISTS payment_terms TEXT;

ALTER TABLE public.inventory_items
  ADD COLUMN IF NOT EXISTS category VARCHAR(100),
  ADD COLUMN IF NOT EXISTS unit_price NUMERIC(12, 2);

ALTER TABLE public.schedule
  ADD COLUMN IF NOT EXISTS staff_id INTEGER REFERENCES public.staff(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS bay_id UUID REFERENCES public.bays(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS job_id INTEGER REFERENCES public.jobs(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS start_time TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS end_time TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_late_checkins_company_count_status
  ON public.late_checkins(company_id, late_count_status);
CREATE INDEX IF NOT EXISTS idx_jobs_company_completed_at
  ON public.jobs(company_id, completed_at);
