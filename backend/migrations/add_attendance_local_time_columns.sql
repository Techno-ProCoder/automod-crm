-- Add local_in_time and local_out_time columns to store the display-ready local
-- clock time at the moment of check-in/check-out (e.g. "10:00:15 AM").
-- These columns are timezone-agnostic strings so every viewer sees the exact
-- time the employee saw on their device, regardless of the viewer's timezone.

ALTER TABLE attendance
  ADD COLUMN IF NOT EXISTS local_in_time  TEXT,
  ADD COLUMN IF NOT EXISTS local_out_time TEXT;

COMMENT ON COLUMN attendance.local_in_time  IS 'Human-readable local time at check-in, e.g. 10:00:15 AM';
COMMENT ON COLUMN attendance.local_out_time IS 'Human-readable local time at check-out, e.g. 06:30:45 PM';
