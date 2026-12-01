-- Per-session checkout feedback (tier 3/4/5 self check-out)
ALTER TABLE attendance
  ADD COLUMN IF NOT EXISTS checkout_rating INTEGER CHECK (checkout_rating IS NULL OR (checkout_rating >= 1 AND checkout_rating <= 5));

ALTER TABLE attendance
  ADD COLUMN IF NOT EXISTS rating_feedback TEXT;

COMMENT ON COLUMN attendance.checkout_rating IS '1-5 star rating for this check-out session';
COMMENT ON COLUMN attendance.rating_feedback IS 'Required when checkout_rating <= 3; optional otherwise';
