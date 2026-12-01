-- Requested customer delivery date/time + reminder slot tracking (3h, 2h, 1h before)
ALTER TABLE public.jobs ADD COLUMN IF NOT EXISTS requested_delivery_at TIMESTAMPTZ;
ALTER TABLE public.jobs ADD COLUMN IF NOT EXISTS delivery_reminder_sent_slots JSONB NOT NULL DEFAULT '[]'::jsonb;

COMMENT ON COLUMN public.jobs.requested_delivery_at IS 'Customer requested delivery date/time; triggers in-app reminders at 3h, 2h, and 1h before.';
COMMENT ON COLUMN public.jobs.delivery_reminder_sent_slots IS 'Hours-before slots already notified, e.g. [3, 2, 1]. Reset when delivery time changes.';
