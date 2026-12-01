-- Fix: Allow tier_level 6 in staff table
-- The check constraint "check_tier_level" on the staff table only allows 1-5,
-- preventing Tier 6 (Store Owner / Warehouse Manager) staff from being created.

-- Drop the existing constraint (try all known names)
ALTER TABLE public.staff DROP CONSTRAINT IF EXISTS check_tier_level;
ALTER TABLE public.staff DROP CONSTRAINT IF EXISTS staff_tier_level_check;
ALTER TABLE public.staff DROP CONSTRAINT IF EXISTS staff_check_tier_level;

-- Re-create it to allow tier levels 1-6 and 11 (Tier 1A)
ALTER TABLE public.staff ADD CONSTRAINT check_tier_level 
  CHECK (tier_level >= 1 AND tier_level <= 11);

-- Also fix tiers table constraint if needed
ALTER TABLE public.tiers DROP CONSTRAINT IF EXISTS tiers_tier_level_check;
ALTER TABLE public.tiers ADD CONSTRAINT tiers_tier_level_check 
  CHECK (tier_level = ANY (ARRAY[0, 1, 2, 3, 4, 5, 6, 11]));

-- Ensure Tier 6 exists in tiers table
INSERT INTO public.tiers (tier_level, tier_name, tier_code, description, max_members, is_active)
SELECT 6, 'Store Owner', 'T6', 'Warehouse/Store Owner - Manages inventory warehouses and supply chain', NULL, true
WHERE NOT EXISTS (SELECT 1 FROM public.tiers WHERE tier_level = 6);

-- Also fix users table constraint if it exists
ALTER TABLE public.users DROP CONSTRAINT IF EXISTS check_tier_level;
ALTER TABLE public.users DROP CONSTRAINT IF EXISTS users_tier_level_check;
ALTER TABLE public.users ADD CONSTRAINT users_tier_level_check 
  CHECK (tier_level >= 0 AND tier_level <= 11);
