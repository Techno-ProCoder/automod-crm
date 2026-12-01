-- Staff: monthly allotted days off (for Monthly wage) + migrate Hourly -> Per Day
-- Run in Supabase SQL editor or psql.

ALTER TABLE staff
  ADD COLUMN IF NOT EXISTS monthly_allotted_days_off INTEGER NOT NULL DEFAULT 0;

COMMENT ON COLUMN staff.monthly_allotted_days_off IS
  'For Monthly wage: paid days off allowed per month; absences beyond this deduct at monthly_salary / (calendar_days_in_month - allotted_days).';

-- Normalize legacy hourly wage type to Per Day
UPDATE staff
SET wage_type = 'Per Day'
WHERE LOWER(TRIM(COALESCE(wage_type, ''))) IN ('hourly', 'hour');

-- Optional: constrain non-negative days off
ALTER TABLE staff
  DROP CONSTRAINT IF EXISTS staff_monthly_allotted_days_off_non_negative;
ALTER TABLE staff
  ADD CONSTRAINT staff_monthly_allotted_days_off_non_negative
  CHECK (monthly_allotted_days_off >= 0);
