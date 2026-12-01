-- Ratings of 4–5 do not enter the low-rating review workflow, so their
-- feedback review status is intentionally NULL.
ALTER TABLE public.attendance
  ALTER COLUMN feedback_review_status DROP NOT NULL;
