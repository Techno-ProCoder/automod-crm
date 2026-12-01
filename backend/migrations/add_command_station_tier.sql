-- Migration: Add Command Station Tier (Tier 7)
-- Description: Read-only warehouse jobs display board tier
-- Date: 2026-06-13
--
-- Note: CHECK includes tier 8 so this migration still applies if tier 8
-- was already seeded by server boot or add_driver_skh_tier.sql.

-- ============================================
-- PART 1: Add Command Station Tier
-- ============================================

ALTER TABLE public.tiers DROP CONSTRAINT IF EXISTS tiers_tier_level_check;

INSERT INTO public.tiers (tier_level, tier_name, tier_code, description, max_members, is_active)
SELECT 7, 'Command Station', 'T7', 'Read-only warehouse jobs display board', NULL, true
WHERE NOT EXISTS (SELECT 1 FROM public.tiers WHERE tier_level = 7);

ALTER TABLE public.tiers ADD CONSTRAINT tiers_tier_level_check
  CHECK (tier_level = ANY (ARRAY[0, 1, 2, 3, 4, 5, 6, 7, 8, 11]));

-- ============================================
-- PART 2: Tier 7 Permissions (read-only jobs + profile)
-- ============================================

INSERT INTO public.tier_permissions (tier_level, module, can_create, can_read, can_update, can_delete, additional_restrictions)
SELECT 7, module, can_create, can_read, can_update, can_delete, additional_restrictions
FROM (VALUES
  (7, 'jobs', false, true, false, false, '{"scope": "assigned_location", "read_only": true}'::jsonb),
  (7, 'profile', false, true, true, false, '{"scope": "own"}'::jsonb)
) AS t(tier_level, module, can_create, can_read, can_update, can_delete, additional_restrictions)
WHERE NOT EXISTS (
  SELECT 1 FROM public.tier_permissions tp
  WHERE tp.tier_level = t.tier_level AND tp.module = t.module
);

-- ============================================
-- VERIFICATION (run manually)
-- ============================================
-- SELECT * FROM public.tiers WHERE tier_level = 7;
-- SELECT * FROM public.tier_permissions WHERE tier_level = 7;
