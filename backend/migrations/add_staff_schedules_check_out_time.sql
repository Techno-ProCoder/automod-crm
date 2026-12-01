-- ============================================
-- Add check_out_time to staff_schedules
-- ============================================

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_name = 'staff_schedules' AND column_name = 'check_out_time'
    ) THEN
        ALTER TABLE staff_schedules
        ADD COLUMN check_out_time TIME;
        COMMENT ON COLUMN staff_schedules.check_out_time IS 'Expected check-out time for the staff member (optional)';
    END IF;
END $$;
