ALTER TABLE public.attendance
  ADD COLUMN IF NOT EXISTS checkout_rating SMALLINT,
  ADD COLUMN IF NOT EXISTS rating_feedback TEXT,
  ADD COLUMN IF NOT EXISTS feedback_review_status VARCHAR(24) NOT NULL DEFAULT 'pending',
  ADD COLUMN IF NOT EXISTS feedback_progress_notes TEXT;

ALTER TABLE public.customers
  ADD COLUMN IF NOT EXISTS customer_type VARCHAR(24) NOT NULL DEFAULT 'individual';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'attendance_checkout_rating_check') THEN
    ALTER TABLE public.attendance
      ADD CONSTRAINT attendance_checkout_rating_check
      CHECK (checkout_rating IS NULL OR checkout_rating BETWEEN 1 AND 5);
  END IF;
END $$;
