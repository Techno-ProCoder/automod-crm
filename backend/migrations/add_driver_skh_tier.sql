-- Migration: Add Driver / SKH Tier (Tier 8)
-- Description: Vehicle relocation tier with entry/exit inspection photos
-- Date: 2026-06-14

-- ============================================
-- PART 1: Add Driver Tier
-- ============================================

ALTER TABLE public.tiers DROP CONSTRAINT IF EXISTS tiers_tier_level_check;
ALTER TABLE public.tiers ADD CONSTRAINT tiers_tier_level_check
  CHECK (tier_level = ANY (ARRAY[0, 1, 2, 3, 4, 5, 6, 7, 8, 11]));

INSERT INTO public.tiers (tier_level, tier_name, tier_code, description, max_members, is_active)
SELECT 8, 'Driver', 'T8', 'Driver / Store Keeping House - vehicle relocation', NULL, true
WHERE NOT EXISTS (SELECT 1 FROM public.tiers WHERE tier_level = 8);

-- ============================================
-- PART 2: Relocation columns on jobs
-- ============================================

ALTER TABLE public.jobs
ADD COLUMN IF NOT EXISTS relocation_status VARCHAR(32) DEFAULT 'at_parking';

ALTER TABLE public.jobs
ADD COLUMN IF NOT EXISTS moved_to_workshop_at TIMESTAMPTZ;

ALTER TABLE public.jobs
ADD COLUMN IF NOT EXISTS returned_to_parking_at TIMESTAMPTZ;

COMMENT ON COLUMN public.jobs.relocation_status IS 'Driver relocation: at_parking | at_workshop | back_to_parking';
COMMENT ON COLUMN public.jobs.moved_to_workshop_at IS 'When driver moved vehicle from parking to workshop';
COMMENT ON COLUMN public.jobs.returned_to_parking_at IS 'When driver returned vehicle from workshop to parking';

-- ============================================
-- PART 3: Tier 8 Permissions (mirror tier 5 operational access)
-- ============================================

INSERT INTO public.tier_permissions (tier_level, module, can_create, can_read, can_update, can_delete, additional_restrictions)
SELECT 8, module, can_create, can_read, can_update, can_delete, additional_restrictions
FROM (VALUES
  (8, 'jobs', false, true, true, false, '{"scope": "assigned_location"}'::jsonb),
  (8, 'attendance', true, true, true, false, '{"scope": "self"}'::jsonb),
  (8, 'messages', true, true, true, false, '{"scope": "own"}'::jsonb),
  (8, 'notifications', false, true, true, false, '{"scope": "own"}'::jsonb),
  (8, 'profile', false, true, true, false, '{"scope": "own"}'::jsonb)
) AS t(tier_level, module, can_create, can_read, can_update, can_delete, additional_restrictions)
WHERE NOT EXISTS (
  SELECT 1 FROM public.tier_permissions tp
  WHERE tp.tier_level = t.tier_level AND tp.module = t.module
);

-- ============================================
-- VERIFICATION (run manually)
-- ============================================
-- SELECT * FROM public.tiers WHERE tier_level = 8;
-- SELECT column_name FROM information_schema.columns WHERE table_name = 'jobs' AND column_name LIKE '%relocation%' OR column_name LIKE 'moved_%' OR column_name LIKE 'returned_%';
-- SELECT * FROM public.tier_permissions WHERE tier_level = 8;
