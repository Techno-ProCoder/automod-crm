-- Track who created each booking (Tier 3 cross-branch scheduling).
-- Matches public.users.id type (integer), same as jobs.created_by, customers.created_by, etc.

ALTER TABLE public.bookings
ADD COLUMN IF NOT EXISTS created_by INTEGER REFERENCES public.users(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_bookings_created_by ON public.bookings(created_by);

COMMENT ON COLUMN public.bookings.created_by IS 'User who submitted the booking (e.g. Tier 3 scheduling for another branch)';
