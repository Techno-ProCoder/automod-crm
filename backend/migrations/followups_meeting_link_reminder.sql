-- Meeting / call link and reminder tracking for lead follow-ups
ALTER TABLE followups ADD COLUMN IF NOT EXISTS meeting_link TEXT;
ALTER TABLE followups ADD COLUMN IF NOT EXISTS reminder_at TIMESTAMPTZ;
ALTER TABLE followups ADD COLUMN IF NOT EXISTS reminder_notified_at TIMESTAMPTZ;

COMMENT ON COLUMN followups.meeting_link IS 'Google Meet or other join URL for scheduled follow-up';
COMMENT ON COLUMN followups.reminder_at IS 'When to send in-app reminder to assignee';
COMMENT ON COLUMN followups.reminder_notified_at IS 'Set when reminder notification was delivered';
