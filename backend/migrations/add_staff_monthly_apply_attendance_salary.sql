-- When wage_type is Monthly: if false, pay full wage_rate regardless of attendance.
-- If true, use monthly_allotted_days_off + absence deduction (existing logic).
ALTER TABLE staff
  ADD COLUMN IF NOT EXISTS monthly_apply_attendance_salary BOOLEAN NOT NULL DEFAULT true;

COMMENT ON COLUMN staff.monthly_apply_attendance_salary IS
  'Monthly wage only: true = deduct for absences beyond allotted days off; false = pay full monthly wage_rate.';
