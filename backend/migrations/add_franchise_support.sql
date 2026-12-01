-- =============================================
-- FRANCHISE SUPPORT MIGRATION
-- Adds franchise location capability to the CRM
-- =============================================

-- 1. Add franchise columns to locations table
ALTER TABLE public.locations
  ADD COLUMN IF NOT EXISTS is_franchise boolean DEFAULT false,
  ADD COLUMN IF NOT EXISTS franchise_owner_id integer,
  ADD COLUMN IF NOT EXISTS franchise_name text;

-- Add foreign key for franchise_owner_id -> staff(id)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE constraint_name = 'locations_franchise_owner_id_fkey'
  ) THEN
    ALTER TABLE public.locations
      ADD CONSTRAINT locations_franchise_owner_id_fkey
      FOREIGN KEY (franchise_owner_id) REFERENCES public.staff(id)
      ON DELETE SET NULL;
  END IF;
END
$$;

-- 2. Add franchise columns to staff table
ALTER TABLE public.staff
  ADD COLUMN IF NOT EXISTS is_franchise_staff boolean DEFAULT false,
  ADD COLUMN IF NOT EXISTS franchise_location_id uuid;

-- Add foreign key for staff.franchise_location_id -> locations(id)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE constraint_name = 'staff_franchise_location_id_fkey'
  ) THEN
    ALTER TABLE public.staff
      ADD CONSTRAINT staff_franchise_location_id_fkey
      FOREIGN KEY (franchise_location_id) REFERENCES public.locations(id)
      ON DELETE SET NULL;
  END IF;
END
$$;

-- 3. Add franchise columns to users table
ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS is_franchise_staff boolean DEFAULT false,
  ADD COLUMN IF NOT EXISTS franchise_location_id uuid;

-- Add foreign key for users.franchise_location_id -> locations(id)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE constraint_name = 'users_franchise_location_id_fkey'
  ) THEN
    ALTER TABLE public.users
      ADD CONSTRAINT users_franchise_location_id_fkey
      FOREIGN KEY (franchise_location_id) REFERENCES public.locations(id)
      ON DELETE SET NULL;
  END IF;
END
$$;

-- 4. Create indexes for efficient franchise queries
CREATE INDEX IF NOT EXISTS idx_locations_is_franchise ON public.locations(is_franchise) WHERE is_franchise = true;
CREATE INDEX IF NOT EXISTS idx_staff_is_franchise_staff ON public.staff(is_franchise_staff) WHERE is_franchise_staff = true;
CREATE INDEX IF NOT EXISTS idx_staff_franchise_location_id ON public.staff(franchise_location_id) WHERE franchise_location_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_users_is_franchise_staff ON public.users(is_franchise_staff) WHERE is_franchise_staff = true;
CREATE INDEX IF NOT EXISTS idx_users_franchise_location_id ON public.users(franchise_location_id) WHERE franchise_location_id IS NOT NULL;

-- 5. Add comment documentation
COMMENT ON COLUMN public.locations.is_franchise IS 'Whether this location is a franchise (independently operated but under the company brand)';
COMMENT ON COLUMN public.locations.franchise_owner_id IS 'Staff ID of the franchise owner (references staff.id)';
COMMENT ON COLUMN public.locations.franchise_name IS 'Display name for the franchise (e.g. "ABC Auto Detailing - Downtown Franchise")';
COMMENT ON COLUMN public.staff.is_franchise_staff IS 'Whether this staff member belongs to a franchise (scoped to franchise location regardless of tier)';
COMMENT ON COLUMN public.staff.franchise_location_id IS 'The franchise location this staff member is scoped to';
COMMENT ON COLUMN public.users.is_franchise_staff IS 'Whether this user belongs to a franchise (scoped to franchise location regardless of tier)';
COMMENT ON COLUMN public.users.franchise_location_id IS 'The franchise location this user is scoped to';
