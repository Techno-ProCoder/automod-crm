-- Tier 1/2 review workflow for low checkout day ratings (< 4).
-- Safe on DBs that already have checkout_rating + rating_feedback (no broad DEFAULT on backfill).

ALTER TABLE public.attendance
  ADD COLUMN IF NOT EXISTS feedback_review_status TEXT;

ALTER TABLE public.attendance
  ADD COLUMN IF NOT EXISTS feedback_progress_notes TEXT;

COMMENT ON COLUMN public.attendance.feedback_review_status IS 'pending | genuine | false_positive — app sets pending when checkout_rating < 4';
COMMENT ON COLUMN public.attendance.feedback_progress_notes IS 'Manager resolution / follow-up when review marked genuine';

-- Optional: refresh PostgREST schema cache (Supabase / self-hosted)
-- NOTIFY pgrst, 'reload schema';
