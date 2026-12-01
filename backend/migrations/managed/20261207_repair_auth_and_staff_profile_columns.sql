-- Columns selected or written by authentication, password reset, and staff
-- profile controllers but absent from the live schema.
ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS phone VARCHAR(30),
  ADD COLUMN IF NOT EXISTS password TEXT,
  ADD COLUMN IF NOT EXISTS profile_pic TEXT,
  ADD COLUMN IF NOT EXISTS last_login TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS is_franchise_staff BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS franchise_location_id UUID REFERENCES public.locations(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS email_verified BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS email_verification_token TEXT,
  ADD COLUMN IF NOT EXISTS password_reset_token TEXT,
  ADD COLUMN IF NOT EXISTS password_reset_expire TIMESTAMPTZ;

ALTER TABLE public.staff
  ADD COLUMN IF NOT EXISTS password TEXT,
  ADD COLUMN IF NOT EXISTS is_franchise_staff BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS franchise_location_id UUID REFERENCES public.locations(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS monthly_allotted_days_off INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS monthly_apply_attendance_salary BOOLEAN DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS wage_per_day NUMERIC,
  ADD COLUMN IF NOT EXISTS availability VARCHAR(30) DEFAULT 'available';

-- Preserve existing bcrypt hashes while populating the columns the login and
-- password-change code reads. Password hashes are never returned by this script.
UPDATE public.staff
SET password = password_hash
WHERE password IS NULL AND password_hash IS NOT NULL;

WITH linked_hashes AS (
  SELECT user_id, MAX(password_hash) AS password_hash
  FROM public.staff
  WHERE user_id IS NOT NULL AND password_hash IS NOT NULL
  GROUP BY user_id
  HAVING COUNT(DISTINCT password_hash) = 1
)
UPDATE public.users AS u
SET password = linked_hashes.password_hash
FROM linked_hashes
WHERE u.id = linked_hashes.user_id AND u.password IS NULL;
