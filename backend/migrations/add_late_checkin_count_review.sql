-- Late check-in review: whether an instance counts toward staff monthly late-check-in total (salary / reporting).
-- late_count_status: pending (not reviewed), counted (approved — adds +1), excused (rejected — does not count)

ALTER TABLE public.late_checkins
  ADD COLUMN IF NOT EXISTS late_count_status text NOT NULL DEFAULT 'pending';

ALTER TABLE public.late_checkins
  ADD COLUMN IF NOT EXISTS late_count_reviewed_at timestamp with time zone;

ALTER TABLE public.late_checkins
  ADD COLUMN IF NOT EXISTS late_count_reviewed_by integer REFERENCES public.users(id);

COMMENT ON COLUMN public.late_checkins.late_count_status IS 'pending | counted | excused — whether this late instance adds to monthly late-check-in counter';

CREATE INDEX IF NOT EXISTS idx_late_checkins_company_staff_status
  ON public.late_checkins (company_id, staff_id, late_count_status);

CREATE INDEX IF NOT EXISTS idx_late_checkins_actual_time
  ON public.late_checkins (company_id, actual_check_in_time);

-- Optional: normalize legacy rows (all were implicitly "not reviewed")
-- UPDATE public.late_checkins SET late_count_status = 'pending' WHERE late_count_status IS NULL;
