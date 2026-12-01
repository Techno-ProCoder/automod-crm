-- Auto-marked absent rows were inserted with in_time NULL and out_time NULL,
-- which made them look like "open sessions" and blocked tier 3–5 check-in.
-- Close those rows so only real check-ins (in_time IS NOT NULL, out_time IS NULL) stay open.

UPDATE public.attendance
SET
  out_time = COALESCE(updated_at, created_at, NOW()),
  updated_at = NOW()
WHERE in_time IS NULL
  AND out_time IS NULL
  AND status = 'absent'
  AND (logs->>'auto_marked')::boolean IS TRUE;
