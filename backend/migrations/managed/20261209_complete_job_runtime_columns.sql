-- Fill columns selected by tiered job boards, relocation, booking, and
-- delivery-reminder controllers.
ALTER TABLE public.jobs
  ADD COLUMN IF NOT EXISTS vehicle_id INTEGER REFERENCES public.vehicles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS staff_id INTEGER REFERENCES public.staff(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS booking_id UUID REFERENCES public.bookings(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS priority VARCHAR(50) NOT NULL DEFAULT 'normal',
  ADD COLUMN IF NOT EXISTS total_amount NUMERIC(12, 2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS relocation_status VARCHAR(32) DEFAULT 'at_parking',
  ADD COLUMN IF NOT EXISTS moved_to_workshop_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS returned_to_parking_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS requested_delivery_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS delivery_reminder_sent_slots JSONB NOT NULL DEFAULT '[]'::JSONB,
  ADD COLUMN IF NOT EXISTS tint_percent VARCHAR(32),
  ADD COLUMN IF NOT EXISTS quality_of_tint VARCHAR(120),
  ADD COLUMN IF NOT EXISTS additional_notes TEXT,
  ADD COLUMN IF NOT EXISTS customer_signature TEXT,
  ADD COLUMN IF NOT EXISTS below_base_price_reason TEXT,
  ADD COLUMN IF NOT EXISTS reimage_description TEXT;

CREATE INDEX IF NOT EXISTS idx_jobs_booking ON public.jobs(booking_id);
CREATE INDEX IF NOT EXISTS idx_jobs_company_location_priority ON public.jobs(company_id, location_id, priority);
CREATE INDEX IF NOT EXISTS idx_jobs_relocation_status ON public.jobs(company_id, location_id, relocation_status);
