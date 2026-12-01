-- ============================================
-- Add email_sent_at to staff_schedules
-- Tracks when a schedule email was last sent to the staff member so the
-- daily 8 PM auto-publish can send only new/changed schedules, while the
-- manual "Publish" button can re-send regardless.
-- ============================================

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_name = 'staff_schedules' AND column_name = 'email_sent_at'
    ) THEN
        ALTER TABLE staff_schedules
        ADD COLUMN email_sent_at TIMESTAMP WITH TIME ZONE;
        COMMENT ON COLUMN staff_schedules.email_sent_at IS 'When the schedule email was last sent to the staff member (NULL = never emailed)';
    END IF;
END $$;
