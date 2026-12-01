-- Migration: Add Tier 6 profile permissions
-- Description: Store owners (Tier 6) use shared /api/tier6/profile routes which require
--              requirePermission('profile', 'read'|'update'). Tier 6 was omitted when
--              profile permissions were originally seeded for tiers 0-5.
-- Date: 2026-06-11

INSERT INTO public.tier_permissions (tier_level, module, can_create, can_read, can_update, can_delete, additional_restrictions)
SELECT 6, 'profile', false, true, true, false, '{"scope": "own"}'::jsonb
WHERE NOT EXISTS (
  SELECT 1 FROM public.tier_permissions
  WHERE tier_level = 6 AND module = 'profile'
);
